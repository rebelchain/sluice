#![cfg(test)]

use super::*;
use soroban_sdk::{
    contract, contractimpl,
    testutils::{Address as _, IssuerFlags, Ledger as _, MockAuth, MockAuthInvoke},
    token::{Client as TokenClient, StellarAssetClient},
    Address, Env, IntoVal,
};

// --- Mock Price Adapter ---

#[contracttype]
enum MockPriceKey {
    Price,
}

#[contract]
pub struct MockPriceAdapter;

#[contractimpl]
impl MockPriceAdapter {
    pub fn set_price(env: Env, price: i128, timestamp: u64) {
        env.storage().instance().set(
            &MockPriceKey::Price,
            &ValidatedPrice {
                price,
                base_price: price,
                reflector_price: price,
                chainlink_price: price,
                deviation_bps: 0,
                timestamp,
                weekend_mode: false,
            },
        );
    }

    pub fn get_price(env: Env) -> ValidatedPrice {
        env.storage()
            .instance()
            .get(&MockPriceKey::Price)
            .expect("mock price not set")
    }
}

// --- Test Harness ---

const BASE_TS: u64 = 1_797_837_210;
const STROOPS: i128 = 10_000_000; // 1.0000000 token

struct Fixture<'a> {
    admin: Address,
    rwa_issuer: Address,
    seller: Address,
    taker: Address,
    rwa_token: TokenClient<'a>,
    rwa_sac_admin: StellarAssetClient<'a>,
    quote_token: TokenClient<'a>,
    quote_sac_admin: StellarAssetClient<'a>,
    settlement: SluiceSettlementClient<'a>,
}

fn setup<'a>(env: &'a Env, allowlist_enabled: bool) -> Fixture<'a> {
    env.ledger().set_timestamp(BASE_TS);

    let admin = Address::generate(env);
    let rwa_issuer = Address::generate(env);
    let quote_issuer = Address::generate(env);
    let seller = Address::generate(env);
    let taker = Address::generate(env);

    // Register Stellar Asset Contracts (SAC) for mockUSDY and USDC
    let rwa_sac = env.register_stellar_asset_contract_v2(rwa_issuer.clone());
    // Enable AUTH_REVOCABLE + AUTH_CLAWBACK_ENABLED on mockUSDY issuer before any balances exist
    rwa_sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    rwa_sac.issuer().set_flag(IssuerFlags::ClawbackEnabledFlag);
    let quote_sac = env.register_stellar_asset_contract_v2(quote_issuer.clone());

    let rwa_token = TokenClient::new(env, &rwa_sac.address());
    let rwa_sac_admin = StellarAssetClient::new(env, &rwa_sac.address());
    let quote_token = TokenClient::new(env, &quote_sac.address());
    let quote_sac_admin = StellarAssetClient::new(env, &quote_sac.address());

    // Mock price-adapter returning 1.0000000 USD
    let adapter_id = env.register(MockPriceAdapter, ());
    let adapter = MockPriceAdapterClient::new(env, &adapter_id);
    adapter.set_price(&PRICE_SCALE, &BASE_TS);

    let config = SettlementConfig {
        rwa_token: rwa_sac.address(),
        quote_token: quote_sac.address(),
        price_adapter: adapter_id,
        allowlist_enabled,
    };

    let settlement_id = env.register(SluiceSettlement, (&admin, &config));
    let settlement = SluiceSettlementClient::new(env, &settlement_id);

    Fixture {
        admin,
        rwa_issuer,
        seller,
        taker,
        rwa_token,
        rwa_sac_admin,
        quote_token,
        quote_sac_admin,
        settlement,
    }
}

// T3: Dutch Auction linear decay 9950 -> 9200 bps and strict floor clamp
#[test]
fn test_dutch_auction_decay_and_floor_9200_bps() {
    let env = Env::default();
    env.mock_all_auths();
    let f = setup(&env, false);

    let amount = 10_000 * STROOPS;
    let duration = 3_600_u64;
    f.rwa_sac_admin.mint(&f.seller, &amount);

    let order_id = f.settlement.open_exit(&f.seller, &amount, &duration);

    // t = 0 -> 9950 bps
    let q0 = f.settlement.current_price(&order_id);
    assert_eq!(q0.discount_bps, 9_950);
    assert_eq!(q0.unit_price, 9_950_000);
    assert_eq!(q0.quote_amount, 9_950 * STROOPS);

    // t = duration / 2 -> 9575 bps
    env.ledger().set_timestamp(BASE_TS + duration / 2);
    let q_mid = f.settlement.current_price(&order_id);
    assert_eq!(q_mid.discount_bps, 9_575);
    assert_eq!(q_mid.unit_price, 9_575_000);
    assert_eq!(q_mid.quote_amount, 9_575 * STROOPS);

    // t = duration -> 9200 bps
    env.ledger().set_timestamp(BASE_TS + duration);
    let q_end = f.settlement.current_price(&order_id);
    assert_eq!(q_end.discount_bps, 9_200);
    assert_eq!(q_end.unit_price, 9_200_000);
    assert_eq!(q_end.quote_amount, 9_200 * STROOPS);

    // t = duration * 10 -> strictly clamped at 9200 bps (never < 9200)
    env.ledger().set_timestamp(BASE_TS + duration * 10);
    let q_far = f.settlement.current_price(&order_id);
    assert_eq!(q_far.discount_bps, 9_200);
    assert_eq!(q_far.quote_amount, 9_200 * STROOPS);
}

// T4: Atomic fill rejects non-allowlisted LP, insufficient balance / slippage, and succeeds in 1 tx
#[test]
fn test_atomic_fill_rejects_insufficient_balance_and_non_allowlisted_lp() {
    let env = Env::default();
    env.mock_all_auths();
    let f = setup(&env, true); // allowlist_enabled = true

    let rwa_amount = 1_000 * STROOPS;
    f.rwa_sac_admin.mint(&f.seller, &rwa_amount);
    let order_id = f.settlement.open_exit(&f.seller, &rwa_amount, &3_600);

    // (a) Non-allowlisted taker rejected with TakerNotAllowlisted; balances unchanged
    f.quote_sac_admin.mint(&f.taker, &(2_000 * STROOPS));
    assert_eq!(
        f.settlement
            .try_fill_exit(&order_id, &f.taker, &(2_000 * STROOPS)),
        Err(Ok(SettlementError::TakerNotAllowlisted))
    );
    assert_eq!(f.rwa_token.balance(&f.settlement.address), rwa_amount);
    assert_eq!(f.quote_token.balance(&f.seller), 0);

    // Allowlist taker
    f.settlement.set_lp_allowlist(&f.taker, &true);

    // (b1) Slippage guard: max_quote_amount below live quote (995 USDC) -> SlippageExceeded
    assert_eq!(
        f.settlement
            .try_fill_exit(&order_id, &f.taker, &(994 * STROOPS)),
        Err(Ok(SettlementError::SlippageExceeded))
    );
    assert_eq!(
        f.settlement.get_order(&order_id).unwrap().status,
        OrderStatus::Open
    );

    // (b2) Allowlisted taker with insufficient USDC balance -> fails atomically, escrow untouched
    let poor_taker = Address::generate(&env);
    f.settlement.set_lp_allowlist(&poor_taker, &true);
    f.quote_sac_admin.mint(&poor_taker, &(100 * STROOPS));
    assert!(f
        .settlement
        .try_fill_exit(&order_id, &poor_taker, &(2_000 * STROOPS))
        .is_err());
    assert_eq!(
        f.settlement.get_order(&order_id).unwrap().status,
        OrderStatus::Open
    );
    assert_eq!(f.rwa_token.balance(&f.settlement.address), rwa_amount);
    assert_eq!(f.quote_token.balance(&poor_taker), 100 * STROOPS);

    // (c) Funded allowlisted taker succeeds in 1 atomic tx
    let receipt = f
        .settlement
        .fill_exit(&order_id, &f.taker, &(1_000 * STROOPS));
    assert_eq!(receipt.order_id, order_id);
    assert_eq!(receipt.rwa_amount, rwa_amount);
    assert_eq!(receipt.quote_amount, 995 * STROOPS);
    assert_eq!(receipt.discount_bps, 9_950);

    // Direct settlement: USDC -> seller, mockUSDY -> taker, contract holds 0 of both
    assert_eq!(f.quote_token.balance(&f.seller), 995 * STROOPS);
    assert_eq!(f.quote_token.balance(&f.settlement.address), 0);
    assert_eq!(f.rwa_token.balance(&f.taker), rwa_amount);
    assert_eq!(f.rwa_token.balance(&f.settlement.address), 0);
    assert_eq!(
        f.settlement.get_order(&order_id).unwrap().status,
        OrderStatus::Filled
    );
    assert_eq!(f.settlement.get_protocol_state().recorded_rwa_balance, 0);
}

// T5: SAC clawback trips 2-layer circuit breaker, freezes protocol, and gates resume_after_reconciliation
#[test]
fn test_sac_clawback_trips_circuit_breaker_and_freezes_protocol() {
    let env = Env::default();
    env.mock_all_auths();
    let f = setup(&env, false);

    let deposit = 100_000 * STROOPS;
    let clawback_amount = 10_000 * STROOPS;
    f.rwa_sac_admin.mint(&f.seller, &(deposit + 1_000 * STROOPS));
    f.quote_sac_admin.mint(&f.taker, &(200_000 * STROOPS));

    let order_id = f.settlement.open_exit(&f.seller, &deposit, &3_600);
    assert_eq!(f.rwa_token.balance(&f.settlement.address), deposit);

    // Issuer executes real SAC clawback(from: settlement_contract, amount: 10_000 mockUSDY)
    f.rwa_sac_admin
        .clawback(&f.settlement.address, &clawback_amount);
    assert_eq!(
        f.rwa_token.balance(&f.settlement.address),
        deposit - clawback_amount
    );

    // (a) Layer-1 inline guard rejects direct open_exit / fill_exit / cancel_exit
    assert_eq!(
        f.settlement
            .try_open_exit(&f.seller, &(1_000 * STROOPS), &3_600),
        Err(Ok(SettlementError::ReserveDeficitDetected))
    );
    assert_eq!(
        f.settlement
            .try_fill_exit(&order_id, &f.taker, &(100_000 * STROOPS)),
        Err(Ok(SettlementError::ReserveDeficitDetected))
    );
    assert_eq!(
        f.settlement.try_cancel_exit(&order_id),
        Err(Ok(SettlementError::ReserveDeficitDetected))
    );

    // (b) Layer-2 permissionless reconcile_and_trip() commits Frozen + deficit
    let report = f.settlement.reconcile_and_trip();
    assert!(report.tripped);
    assert_eq!(report.status, ProtocolStatus::Frozen);
    assert_eq!(report.recorded_rwa_balance, deposit);
    assert_eq!(report.actual_rwa_balance, deposit - clawback_amount);
    assert_eq!(report.deficit, clawback_amount);

    let state = f.settlement.get_protocol_state();
    assert_eq!(state.status, ProtocolStatus::Frozen);
    assert_eq!(state.deficit, clawback_amount);

    // (c) Subsequent open_exit, fill_exit, cancel_exit all fail fast with ProtocolFrozen
    assert_eq!(
        f.settlement
            .try_open_exit(&f.seller, &(1_000 * STROOPS), &3_600),
        Err(Ok(SettlementError::ProtocolFrozen))
    );
    assert_eq!(
        f.settlement
            .try_fill_exit(&order_id, &f.taker, &(100_000 * STROOPS)),
        Err(Ok(SettlementError::ProtocolFrozen))
    );
    assert_eq!(
        f.settlement.try_cancel_exit(&order_id),
        Err(Ok(SettlementError::ProtocolFrozen))
    );

    // (d) Solvency-gated resume_after_reconciliation:
    // Still in deficit -> rejected
    assert_eq!(
        f.settlement.try_resume_after_reconciliation(),
        Err(Ok(SettlementError::ReserveDeficitDetected))
    );

    // Replenish deficit - 1 stroop -> still 1 stroop short -> rejected!
    f.rwa_sac_admin
        .mint(&f.settlement.address, &(clawback_amount - 1));
    assert_eq!(
        f.settlement.try_resume_after_reconciliation(),
        Err(Ok(SettlementError::ReserveDeficitDetected))
    );

    // Replenish the final 1 stroop -> full solvency restored -> resume succeeds
    f.rwa_sac_admin.mint(&f.settlement.address, &1);
    f.settlement.resume_after_reconciliation();

    let resumed = f.settlement.get_protocol_state();
    assert_eq!(resumed.status, ProtocolStatus::Active);
    assert_eq!(resumed.deficit, 0);
    assert_eq!(resumed.actual_rwa_balance, resumed.recorded_rwa_balance);

    // Keep issuer & admin fields meaningfully used
    assert_ne!(f.admin, f.rwa_issuer);
}

// T6: cancel_exit seller-only auth and double-fill / double-cancel prevention
#[test]
fn test_cancel_exit_auth_and_double_fill_prevention() {
    let env = Env::default();
    let f = setup(&env, false);

    let amount = 5_000 * STROOPS;
    // Mint and open_exit with mocked auths
    env.mock_all_auths();
    f.rwa_sac_admin.mint(&f.seller, &amount);
    f.quote_sac_admin.mint(&f.taker, &(10_000 * STROOPS));
    let order_id = f.settlement.open_exit(&f.seller, &amount, &3_600);

    // Non-seller mocked auth on cancel_exit must fail
    let attacker = Address::generate(&env);
    let err = f
        .settlement
        .mock_auths(&[MockAuth {
            address: &attacker,
            invoke: &MockAuthInvoke {
                contract: &f.settlement.address,
                fn_name: "cancel_exit",
                args: (order_id,).into_val(&env),
                sub_invokes: &[],
            },
        }])
        .try_cancel_exit(&order_id);
    assert!(err.is_err());

    // Seller cancels Open order -> full RWA returned, recorded decremented, status Cancelled
    env.mock_all_auths();
    f.settlement.cancel_exit(&order_id);
    assert_eq!(f.rwa_token.balance(&f.seller), amount);
    assert_eq!(f.rwa_token.balance(&f.settlement.address), 0);
    assert_eq!(f.settlement.get_protocol_state().recorded_rwa_balance, 0);
    assert_eq!(
        f.settlement.get_order(&order_id).unwrap().status,
        OrderStatus::Cancelled
    );

    // Subsequent fill_exit or second cancel_exit fails with OrderNotOpen
    assert_eq!(
        f.settlement
            .try_fill_exit(&order_id, &f.taker, &(10_000 * STROOPS)),
        Err(Ok(SettlementError::OrderNotOpen))
    );
    assert_eq!(
        f.settlement.try_cancel_exit(&order_id),
        Err(Ok(SettlementError::OrderNotOpen))
    );
}

// T7 (Invariant): actual == recorded == sum(open_orders.rwa_amount) across N >= 50 random steps
#[test]
fn test_invariant_actual_equals_recorded_balance_across_random_steps() {
    extern crate alloc;
    use alloc::vec::Vec;

    let env = Env::default();
    env.mock_all_auths();
    let f = setup(&env, false);

    // Generous balances for 60 pseudo-random operations
    f.rwa_sac_admin.mint(&f.seller, &(50_000_000 * STROOPS));
    f.quote_sac_admin.mint(&f.taker, &(50_000_000 * STROOPS));

    // Deterministic xorshift64 PRNG
    let mut seed: u64 = 0x51A1_CE00_CAFE_BABE;
    let mut next_rand = || -> u64 {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed
    };

    let mut open_orders: Vec<(u64, i128)> = Vec::new();
    let mut current_ts = BASE_TS;

    for _step in 0..64 {
        // Advance time by 0..600 seconds
        current_ts += next_rand() % 600;
        env.ledger().set_timestamp(current_ts);

        let action = next_rand() % 10;
        if open_orders.is_empty() || action < 5 {
            // Open exit (50% of steps, or whenever no open orders)
            let amt = ((next_rand() % 10_000) + 1) as i128 * STROOPS;
            let dur = MIN_DURATION_SECS + (next_rand() % 7_200);
            let id = f.settlement.open_exit(&f.seller, &amt, &dur);
            open_orders.push((id, amt));
        } else if action < 8 {
            // Fill random open order (30% of steps)
            let idx = (next_rand() as usize) % open_orders.len();
            let (id, _) = open_orders.swap_remove(idx);
            let q = f.settlement.current_price(&id);
            f.settlement.fill_exit(&id, &f.taker, &q.quote_amount);
        } else {
            // Cancel random open order (20% of steps)
            let idx = (next_rand() as usize) % open_orders.len();
            let (id, _) = open_orders.swap_remove(idx);
            f.settlement.cancel_exit(&id);
        }

        // Assert invariant after EVERY step
        let state = f.settlement.get_protocol_state();
        let expected_open_sum: i128 = open_orders.iter().map(|(_, amt)| *amt).sum();
        let actual_balance = f.rwa_token.balance(&f.settlement.address);

        assert_eq!(actual_balance, state.recorded_rwa_balance);
        assert_eq!(state.recorded_rwa_balance, expected_open_sum);
        assert_eq!(state.status, ProtocolStatus::Active);
        assert_eq!(state.deficit, 0);
    }
}

// The admin functions: a mocked signature of anyone else is refused, the admin's is accepted.
#[test]
fn test_resume_requires_admin_auth() {
    let env = Env::default();
    env.mock_all_auths();
    let f = setup(&env, false);

    let deposit = 1_000 * STROOPS;
    f.rwa_sac_admin.mint(&f.seller, &deposit);
    f.settlement.open_exit(&f.seller, &deposit, &3_600);
    f.rwa_sac_admin.clawback(&f.settlement.address, &STROOPS);
    f.settlement.reconcile_and_trip();
    f.rwa_sac_admin.mint(&f.settlement.address, &STROOPS);

    let outsider = Address::generate(&env);
    let refused = f
        .settlement
        .mock_auths(&[MockAuth {
            address: &outsider,
            invoke: &MockAuthInvoke {
                contract: &f.settlement.address,
                fn_name: "resume_after_reconciliation",
                args: ().into_val(&env),
                sub_invokes: &[],
            },
        }])
        .try_resume_after_reconciliation();
    assert!(refused.is_err(), "resume_after_reconciliation accepted a non-admin");
    assert_eq!(f.settlement.get_protocol_state().status, ProtocolStatus::Frozen);

    // The same call with the admin's signature succeeds
    f.settlement
        .mock_auths(&[MockAuth {
            address: &f.admin,
            invoke: &MockAuthInvoke {
                contract: &f.settlement.address,
                fn_name: "resume_after_reconciliation",
                args: ().into_val(&env),
                sub_invokes: &[],
            },
        }])
        .resume_after_reconciliation();
    assert_eq!(f.settlement.get_protocol_state().status, ProtocolStatus::Active);
}

#[test]
fn test_allowlist_setters_require_admin_auth() {
    let env = Env::default();
    let f = setup(&env, false);
    let outsider = Address::generate(&env);
    let lp = Address::generate(&env);

    let mode = MockAuthInvoke {
        contract: &f.settlement.address,
        fn_name: "set_allowlist_mode",
        args: (true,).into_val(&env),
        sub_invokes: &[],
    };
    let refused = f
        .settlement
        .mock_auths(&[MockAuth { address: &outsider, invoke: &mode }])
        .try_set_allowlist_mode(&true);
    assert!(refused.is_err(), "set_allowlist_mode accepted a non-admin");
    assert!(!f.settlement.get_protocol_state().allowlist_enabled);

    f.settlement
        .mock_auths(&[MockAuth { address: &f.admin, invoke: &mode }])
        .set_allowlist_mode(&true);
    assert!(f.settlement.get_protocol_state().allowlist_enabled);

    let allow = MockAuthInvoke {
        contract: &f.settlement.address,
        fn_name: "set_lp_allowlist",
        args: (lp.clone(), true).into_val(&env),
        sub_invokes: &[],
    };
    let refused = f
        .settlement
        .mock_auths(&[MockAuth { address: &outsider, invoke: &allow }])
        .try_set_lp_allowlist(&lp, &true);
    assert!(refused.is_err(), "set_lp_allowlist accepted a non-admin");

    f.settlement
        .mock_auths(&[MockAuth { address: &f.admin, invoke: &allow }])
        .set_lp_allowlist(&lp, &true);
}

#[test]
fn test_open_exit_rejects_invalid_amount_and_duration() {
    let env = Env::default();
    env.mock_all_auths();
    let f = setup(&env, false);
    f.rwa_sac_admin.mint(&f.seller, &(10 * STROOPS));

    for amount in [0, -1] {
        assert_eq!(
            f.settlement.try_open_exit(&f.seller, &amount, &3_600),
            Err(Ok(SettlementError::InvalidAmount)),
            "open_exit did not reject the amount {amount}"
        );
    }
    for duration in [MIN_DURATION_SECS - 1, MAX_DURATION_SECS + 1] {
        assert_eq!(
            f.settlement.try_open_exit(&f.seller, &STROOPS, &duration),
            Err(Ok(SettlementError::InvalidDuration)),
            "open_exit did not reject the duration {duration}"
        );
    }

    // Control: both limits themselves are accepted
    f.settlement.open_exit(&f.seller, &STROOPS, &MIN_DURATION_SECS);
    f.settlement.open_exit(&f.seller, &STROOPS, &MAX_DURATION_SECS);
}
