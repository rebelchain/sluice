#![cfg(test)]

use super::*;
use soroban_sdk::{
    contract, contractimpl, symbol_short,
    testutils::{Address as _, Ledger as _, MockAuth, MockAuthInvoke},
    Address, BytesN, Env, IntoVal, I256,
};

// --- Mock Reflector SEP-40 Contract ---

#[contracttype]
enum MockReflectorKey {
    Data,
}

#[contract]
pub struct MockReflector;

#[contractimpl]
impl MockReflector {
    pub fn set_price(env: Env, price: i128, timestamp: u64) {
        env.storage()
            .instance()
            .set(&MockReflectorKey::Data, &PriceData { price, timestamp });
    }

    pub fn clear_price(env: Env) {
        env.storage().instance().remove(&MockReflectorKey::Data);
    }

    pub fn lastprice(env: Env, _asset: Asset) -> Option<PriceData> {
        env.storage().instance().get(&MockReflectorKey::Data)
    }
}

// --- Mock Chainlink DataFeedsProxy Contract ---

#[contracttype]
enum MockChainlinkKey {
    Round,
}

#[contract]
pub struct MockChainlinkProxy;

#[contractimpl]
impl MockChainlinkProxy {
    pub fn set_round(env: Env, answer: I256, round_id: u64, timestamp: u64) {
        env.storage().instance().set(
            &MockChainlinkKey::Round,
            &Round {
                answer,
                round_id,
                timestamp,
            },
        );
    }

    pub fn clear_round(env: Env) {
        env.storage().instance().remove(&MockChainlinkKey::Round);
    }

    pub fn latest_round(
        env: Env,
        _data_id: BytesN<32>,
        decimals: u32,
    ) -> Result<Round, ProxyReadError> {
        if decimals != CHAINLINK_DECIMALS {
            return Err(ProxyReadError::InvalidDecimals);
        }
        env.storage()
            .instance()
            .get(&MockChainlinkKey::Round)
            .ok_or(ProxyReadError::NoDataPresent)
    }
}

// --- Test Harness ---

const BASE_TS: u64 = 1_797_837_210;

fn usdc_data_id(env: &Env) -> BytesN<32> {
    BytesN::from_array(
        env,
        &[
            0x01, 0xa8, 0x0f, 0xf2, 0x16, 0x00, 0x03, 0x32, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
            0x00, 0x00, 0x00, 0x00,
        ],
    )
}

struct TestFixture<'a> {
    reflector: MockReflectorClient<'a>,
    chainlink: MockChainlinkProxyClient<'a>,
    adapter: PriceAdapterClient<'a>,
}

fn setup<'a>(env: &'a Env, weekend_mode: bool, weekend_haircut_bps: u32) -> TestFixture<'a> {
    env.ledger().set_timestamp(BASE_TS);

    let admin = Address::generate(env);
    let reflector_id = env.register(MockReflector, ());
    let chainlink_id = env.register(MockChainlinkProxy, ());

    let reflector = MockReflectorClient::new(env, &reflector_id);
    let chainlink = MockChainlinkProxyClient::new(env, &chainlink_id);

    // Live-like USDC/USD prices from Testnet spike:
    // Reflector 14dp: 99_984_967_732_979 -> 9_998_496 (7dp)
    // Chainlink 18dp: 999_835_420_000_000_000 -> 9_998_354 (7dp)
    reflector.set_price(&99_984_967_732_979, &(BASE_TS - 210));
    chainlink.set_round(
        &I256::from_i128(env, 999_835_420_000_000_000),
        &96,
        &(BASE_TS - 40_246),
    );

    let config = OracleConfig {
        reflector: reflector_id,
        reflector_asset: symbol_short!("USDC"),
        chainlink_proxy: chainlink_id,
        chainlink_data_id: usdc_data_id(env),
        max_staleness: 90_000,
        max_deviation_bps: 150,
        weekend_mode,
        weekend_haircut_bps,
    };

    let adapter_id = env.register(PriceAdapter, (&admin, &config));
    let adapter = PriceAdapterClient::new(env, &adapter_id);

    TestFixture {
        reflector,
        chainlink,
        adapter,
    }
}

#[test]
fn test_happy_path_normalization_and_weekend_haircut() {
    let env = Env::default();
    env.mock_all_auths();
    let f = setup(&env, false, 0);

    let res = f.adapter.get_price();
    // Reflector: 99_984_967_732_979 / 10^7 = 9_998_496
    // Chainlink: 999_835_420_000_000_000 / 10^11 = 9_998_354
    // Avg: (9_998_496 + 9_998_354) / 2 = 9_998_425
    assert_eq!(res.reflector_price, 9_998_496);
    assert_eq!(res.chainlink_price, 9_998_354);
    assert_eq!(res.base_price, 9_998_425);
    assert_eq!(res.price, 9_998_425);
    assert_eq!(res.deviation_bps, 0); // 142 * 10000 / 9_998_354 = 0 bps
    assert_eq!(res.timestamp, BASE_TS - 40_246); // min(ref_ts, cl_ts)
    assert!(!res.weekend_mode);

    // Enable weekend mode with 50 bps (0.50%) haircut
    f.adapter.set_weekend_mode(&true, &50);
    let wknd = f.adapter.get_price();
    let expected_haircut_price = (9_998_425_i128 * 9_950) / 10_000; // 9_948_432
    assert_eq!(wknd.base_price, 9_998_425);
    assert_eq!(wknd.price, expected_haircut_price);
    assert!(wknd.weekend_mode);

    // Disable weekend mode -> back to base_price
    f.adapter.set_weekend_mode(&false, &50);
    let weekday = f.adapter.get_price();
    assert_eq!(weekday.price, 9_998_425);
    assert!(!weekday.weekend_mode);
}

#[test]
fn test_rejects_stale_oracle() {
    let env = Env::default();
    let f = setup(&env, false, 0);

    // Boundary: exactly 90_000s old succeeds
    f.chainlink.set_round(
        &I256::from_i128(&env, 1_000_000_000_000_000_000),
        &97,
        &(BASE_TS - 90_000),
    );
    f.reflector.set_price(&100_000_000_000_000, &BASE_TS);
    assert!(f.adapter.try_get_price().is_ok());

    // Chainlink stale: 90_001s old -> StalePrice
    f.chainlink.set_round(
        &I256::from_i128(&env, 1_000_000_000_000_000_000),
        &98,
        &(BASE_TS - 90_001),
    );
    assert_eq!(f.adapter.try_get_price(), Err(Ok(PriceError::StalePrice)));

    // Reset Chainlink fresh, make Reflector stale -> StalePrice
    f.chainlink.set_round(
        &I256::from_i128(&env, 1_000_000_000_000_000_000),
        &99,
        &(BASE_TS - 100),
    );
    f.reflector
        .set_price(&100_000_000_000_000, &(BASE_TS - 90_001));
    assert_eq!(f.adapter.try_get_price(), Err(Ok(PriceError::StalePrice)));

    // Future timestamp on Reflector -> StalePrice
    f.reflector
        .set_price(&100_000_000_000_000, &(BASE_TS + 1));
    assert_eq!(f.adapter.try_get_price(), Err(Ok(PriceError::StalePrice)));
}

#[test]
fn test_rejects_oracle_deviation_over_150_bps() {
    let env = Env::default();
    let f = setup(&env, false, 0);

    // Reflector = 1.0000000 (100_000_000_000_000 @ 14dp)
    // Chainlink = 1.0150000 (1_015_000_000_000_000_000 @ 18dp) -> exactly 150 bps -> OK
    f.reflector.set_price(&100_000_000_000_000, &BASE_TS);
    f.chainlink.set_round(
        &I256::from_i128(&env, 1_015_000_000_000_000_000),
        &100,
        &BASE_TS,
    );
    let ok_res = f.adapter.get_price();
    assert_eq!(ok_res.deviation_bps, 150);

    // Chainlink = 1.0160000 -> 160 bps > 150 bps -> DeviationExceeded
    f.chainlink.set_round(
        &I256::from_i128(&env, 1_016_000_000_000_000_000),
        &101,
        &BASE_TS,
    );
    assert_eq!(
        f.adapter.try_get_price(),
        Err(Ok(PriceError::DeviationExceeded))
    );
}

#[test]
fn test_admin_auth_and_config_guards() {
    let env = Env::default();
    let f = setup(&env, false, 0);

    // Non-admin mocked auth must be rejected for set_weekend_mode and update_guards
    let non_admin = Address::generate(&env);
    let wknd_err = f
        .adapter
        .mock_auths(&[MockAuth {
            address: &non_admin,
            invoke: &MockAuthInvoke {
                contract: &f.adapter.address,
                fn_name: "set_weekend_mode",
                args: (true, 50_u32).into_val(&env),
                sub_invokes: &[],
            },
        }])
        .try_set_weekend_mode(&true, &50);
    assert!(wknd_err.is_err());

    let grd_err = f
        .adapter
        .mock_auths(&[MockAuth {
            address: &non_admin,
            invoke: &MockAuthInvoke {
                contract: &f.adapter.address,
                fn_name: "update_guards",
                args: (3_600_u64, 100_u32).into_val(&env),
                sub_invokes: &[],
            },
        }])
        .try_update_guards(&3_600, &100);
    assert!(grd_err.is_err());

    // With admin auth mocked, valid updates succeed
    env.mock_all_auths();
    f.adapter.update_guards(&3_600, &100);
    let cfg = f.adapter.get_config();
    assert_eq!(cfg.max_staleness, 3_600);
    assert_eq!(cfg.max_deviation_bps, 100);

    // Invalid guard bounds rejected
    assert_eq!(
        f.adapter.try_update_guards(&0, &100),
        Err(Ok(PriceError::InvalidConfig))
    );
    assert_eq!(
        f.adapter.try_update_guards(&3_600, &0),
        Err(Ok(PriceError::InvalidConfig))
    );
    assert_eq!(
        f.adapter.try_update_guards(&3_600, &1_001),
        Err(Ok(PriceError::InvalidConfig))
    );
    assert_eq!(
        f.adapter.try_set_weekend_mode(&true, &(MAX_WEEKEND_HAIRCUT_BPS + 1)),
        Err(Ok(PriceError::InvalidConfig))
    );
}

#[test]
#[should_panic(expected = "Error(Contract, #7)")]
fn test_constructor_rejects_invalid_config() {
    let env = Env::default();
    let admin = Address::generate(&env);
    let reflector_id = env.register(MockReflector, ());
    let chainlink_id = env.register(MockChainlinkProxy, ());

    let bad_config = OracleConfig {
        reflector: reflector_id,
        reflector_asset: symbol_short!("USDC"),
        chainlink_proxy: chainlink_id,
        chainlink_data_id: usdc_data_id(&env),
        max_staleness: 0, // invalid
        max_deviation_bps: 150,
        weekend_mode: false,
        weekend_haircut_bps: 0,
    };
    let _ = env.register(PriceAdapter, (&admin, &bad_config));
}

#[test]
fn test_rejects_missing_or_non_positive_oracle_prices() {
    let env = Env::default();
    let f = setup(&env, false, 0);

    // Reflector returns None -> ReflectorNoPrice
    f.reflector.clear_price();
    assert_eq!(
        f.adapter.try_get_price(),
        Err(Ok(PriceError::ReflectorNoPrice))
    );

    // Restore Reflector, clear Chainlink -> ChainlinkNoPrice
    f.reflector.set_price(&100_000_000_000_000, &BASE_TS);
    f.chainlink.clear_round();
    assert_eq!(
        f.adapter.try_get_price(),
        Err(Ok(PriceError::ChainlinkNoPrice))
    );

    // Zero price -> InvalidPrice
    f.chainlink
        .set_round(&I256::from_i128(&env, 0), &102, &BASE_TS);
    assert_eq!(
        f.adapter.try_get_price(),
        Err(Ok(PriceError::InvalidPrice))
    );
}

#[test]
fn test_rejects_future_chainlink_timestamp() {
    let env = Env::default();
    let f = setup(&env, false, 0);
    let one = I256::from_i128(&env, 1_000_000_000_000_000_000);
    f.reflector.set_price(&100_000_000_000_000, &BASE_TS);

    // Control: a round stamped with the current ledger time is accepted
    f.chainlink.set_round(&one, &110, &BASE_TS);
    assert!(f.adapter.try_get_price().is_ok());

    // One second ahead of the ledger -> StalePrice, not a price and not a crash
    f.chainlink.set_round(&one, &111, &(BASE_TS + 1));
    assert_eq!(
        f.adapter.try_get_price(),
        Err(Ok(PriceError::StalePrice)),
        "get_price did not reject a future Chainlink timestamp"
    );
}
