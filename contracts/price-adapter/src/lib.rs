#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, Address,
    BytesN, Env, Symbol, I256,
};

pub const PRICE_SCALE: i128 = 10_000_000; // 7 decimals (Stellar stroops)
pub const BPS_DENOMINATOR: i128 = 10_000;
pub const MAX_DEVIATION_BPS_LIMIT: u32 = 1_000; // 10% safety cap
pub const MAX_WEEKEND_HAIRCUT_BPS: u32 = 1_000; // 10% safety cap per CONTRACTS.md
pub const REFLECTOR_SCALE_DIVISOR: i128 = 10_000_000; // 14 dp -> 7 dp (10^7)
pub const CHAINLINK_DECIMALS: u32 = 18;
pub const CHAINLINK_SCALE_DIVISOR: i128 = 100_000_000_000; // 18 dp -> 7 dp (10^11)

// --- External Oracle Interfaces ---

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Asset {
    Stellar(Address),
    Other(Symbol),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PriceData {
    pub price: i128,
    pub timestamp: u64,
}

#[contractclient(name = "ReflectorClient")]
pub trait ReflectorInterface {
    fn lastprice(env: Env, asset: Asset) -> Option<PriceData>;
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Round {
    pub answer: I256,
    pub round_id: u64,
    pub timestamp: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum ProxyReadError {
    NoDataPresent = 50,
    InvalidDecimals = 51,
    RoundsToZero = 52,
}

#[contractclient(name = "ChainlinkProxyClient")]
pub trait ChainlinkProxyInterface {
    fn latest_round(
        env: Env,
        data_id: BytesN<32>,
        decimals: u32,
    ) -> Result<Round, ProxyReadError>;
}

// --- Price Adapter Types ---

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct OracleConfig {
    pub reflector: Address,
    pub reflector_asset: Symbol,
    pub chainlink_proxy: Address,
    pub chainlink_data_id: BytesN<32>,
    pub max_staleness: u64,
    pub max_deviation_bps: u32,
    pub weekend_mode: bool,
    pub weekend_haircut_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ValidatedPrice {
    pub price: i128,
    pub base_price: i128,
    pub reflector_price: i128,
    pub chainlink_price: i128,
    pub deviation_bps: u32,
    pub timestamp: u64,
    pub weekend_mode: bool,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum PriceError {
    Unauthorized = 1,
    ReflectorNoPrice = 2,
    ChainlinkNoPrice = 3,
    InvalidPrice = 4,
    StalePrice = 5,
    DeviationExceeded = 6,
    InvalidConfig = 7,
    Overflow = 8,
}

#[contracttype]
pub enum DataKey {
    Admin,
    Config,
}

#[contractevent(topics = ["wknd_cfg"])]
pub struct WeekendConfigUpdated {
    pub enabled: bool,
    pub haircut_bps: u32,
}

#[contractevent(topics = ["grd_cfg"])]
pub struct GuardsConfigUpdated {
    pub max_staleness: u64,
    pub max_deviation_bps: u32,
}

#[contract]
pub struct PriceAdapter;

fn validate_config(config: &OracleConfig) -> Result<(), PriceError> {
    if config.max_staleness == 0
        || config.max_deviation_bps == 0
        || config.max_deviation_bps > MAX_DEVIATION_BPS_LIMIT
        || config.weekend_haircut_bps > MAX_WEEKEND_HAIRCUT_BPS
    {
        return Err(PriceError::InvalidConfig);
    }
    Ok(())
}

#[contractimpl]
impl PriceAdapter {
    pub fn __constructor(
        env: Env,
        admin: Address,
        config: OracleConfig,
    ) -> Result<(), PriceError> {
        validate_config(&config)?;
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Config, &config);
        Ok(())
    }

    pub fn get_price(env: Env) -> Result<ValidatedPrice, PriceError> {
        let config: OracleConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(PriceError::InvalidConfig)?;

        // 1. Read Reflector SEP-40 (14 dp)
        let reflector_client = ReflectorClient::new(&env, &config.reflector);
        let ref_data = reflector_client
            .try_lastprice(&Asset::Other(config.reflector_asset.clone()))
            .map_err(|_| PriceError::ReflectorNoPrice)?
            .map_err(|_| PriceError::ReflectorNoPrice)?
            .ok_or(PriceError::ReflectorNoPrice)?;

        if ref_data.price <= 0 {
            return Err(PriceError::InvalidPrice);
        }
        let reflector_price = ref_data
            .price
            .checked_div(REFLECTOR_SCALE_DIVISOR)
            .ok_or(PriceError::Overflow)?;
        if reflector_price <= 0 {
            return Err(PriceError::InvalidPrice);
        }

        // 2. Read Chainlink DataFeedsProxy (18 dp)
        let chainlink_client = ChainlinkProxyClient::new(&env, &config.chainlink_proxy);
        let cl_round = chainlink_client
            .try_latest_round(&config.chainlink_data_id, &CHAINLINK_DECIMALS)
            .map_err(|_| PriceError::ChainlinkNoPrice)?
            .map_err(|_| PriceError::ChainlinkNoPrice)?;

        let cl_raw = cl_round.answer.to_i128().ok_or(PriceError::Overflow)?;
        if cl_raw <= 0 {
            return Err(PriceError::InvalidPrice);
        }
        let chainlink_price = cl_raw
            .checked_div(CHAINLINK_SCALE_DIVISOR)
            .ok_or(PriceError::Overflow)?;
        if chainlink_price <= 0 {
            return Err(PriceError::InvalidPrice);
        }

        // 3. Staleness guard (rejects age > max_staleness or future timestamps)
        let now = env.ledger().timestamp();
        if ref_data.timestamp > now || cl_round.timestamp > now {
            return Err(PriceError::StalePrice);
        }
        if now - ref_data.timestamp > config.max_staleness
            || now - cl_round.timestamp > config.max_staleness
        {
            return Err(PriceError::StalePrice);
        }

        // 4. Cross-oracle deviation guard
        let diff = if reflector_price >= chainlink_price {
            reflector_price
                .checked_sub(chainlink_price)
                .ok_or(PriceError::Overflow)?
        } else {
            chainlink_price
                .checked_sub(reflector_price)
                .ok_or(PriceError::Overflow)?
        };
        let min_price = if reflector_price <= chainlink_price {
            reflector_price
        } else {
            chainlink_price
        };
        let deviation_bps_i128 = diff
            .checked_mul(BPS_DENOMINATOR)
            .ok_or(PriceError::Overflow)?
            .checked_div(min_price)
            .ok_or(PriceError::Overflow)?;
        let deviation_bps = u32::try_from(deviation_bps_i128).map_err(|_| PriceError::Overflow)?;

        if deviation_bps > config.max_deviation_bps {
            return Err(PriceError::DeviationExceeded);
        }

        let base_price = reflector_price
            .checked_add(chainlink_price)
            .ok_or(PriceError::Overflow)?
            .checked_div(2)
            .ok_or(PriceError::Overflow)?;

        let price = if config.weekend_mode && config.weekend_haircut_bps > 0 {
            let factor = BPS_DENOMINATOR
                .checked_sub(config.weekend_haircut_bps as i128)
                .ok_or(PriceError::Overflow)?;
            base_price
                .checked_mul(factor)
                .ok_or(PriceError::Overflow)?
                .checked_div(BPS_DENOMINATOR)
                .ok_or(PriceError::Overflow)?
        } else {
            base_price
        };

        if price <= 0 {
            return Err(PriceError::InvalidPrice);
        }

        let timestamp = if ref_data.timestamp <= cl_round.timestamp {
            ref_data.timestamp
        } else {
            cl_round.timestamp
        };

        Ok(ValidatedPrice {
            price,
            base_price,
            reflector_price,
            chainlink_price,
            deviation_bps,
            timestamp,
            weekend_mode: config.weekend_mode,
        })
    }

    pub fn get_config(env: Env) -> OracleConfig {
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .expect("config not initialized")
    }

    pub fn set_weekend_mode(
        env: Env,
        enabled: bool,
        haircut_bps: u32,
    ) -> Result<(), PriceError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(PriceError::Unauthorized)?;
        admin.require_auth();

        if haircut_bps > MAX_WEEKEND_HAIRCUT_BPS {
            return Err(PriceError::InvalidConfig);
        }

        let mut config: OracleConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(PriceError::InvalidConfig)?;
        config.weekend_mode = enabled;
        config.weekend_haircut_bps = haircut_bps;
        env.storage().instance().set(&DataKey::Config, &config);

        WeekendConfigUpdated {
            enabled,
            haircut_bps,
        }
        .publish(&env);

        Ok(())
    }

    pub fn update_guards(
        env: Env,
        max_staleness: u64,
        max_deviation_bps: u32,
    ) -> Result<(), PriceError> {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .ok_or(PriceError::Unauthorized)?;
        admin.require_auth();

        if max_staleness == 0
            || max_deviation_bps == 0
            || max_deviation_bps > MAX_DEVIATION_BPS_LIMIT
        {
            return Err(PriceError::InvalidConfig);
        }

        let mut config: OracleConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .ok_or(PriceError::InvalidConfig)?;
        config.max_staleness = max_staleness;
        config.max_deviation_bps = max_deviation_bps;
        env.storage().instance().set(&DataKey::Config, &config);

        GuardsConfigUpdated {
            max_staleness,
            max_deviation_bps,
        }
        .publish(&env);

        Ok(())
    }
}

#[cfg(test)]
mod test;
