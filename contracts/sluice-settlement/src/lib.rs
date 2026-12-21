#![no_std]

use soroban_sdk::{
    contract, contractclient, contracterror, contractevent, contractimpl, contracttype, token,
    Address, Env,
};

pub const START_BPS: u32 = 9_950; // 99.50% of oracle reference price
pub const FLOOR_BPS: u32 = 9_200; // 92.00% floor
pub const BPS_DENOMINATOR: i128 = 10_000;
pub const PRICE_SCALE: i128 = 10_000_000; // 7 decimals
pub const MIN_DURATION_SECS: u64 = 60;
pub const MAX_DURATION_SECS: u64 = 86_400;

// --- External Price Adapter Interface ---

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

#[contractclient(name = "PriceAdapterClient")]
pub trait PriceAdapterInterface {
    fn get_price(env: Env) -> ValidatedPrice;
}

// --- Settlement Types ---

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ProtocolStatus {
    Active = 0,
    Frozen = 1,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum OrderStatus {
    Open = 0,
    Filled = 1,
    Cancelled = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SettlementConfig {
    pub rwa_token: Address,
    pub quote_token: Address,
    pub price_adapter: Address,
    pub allowlist_enabled: bool,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExitOrder {
    pub order_id: u64,
    pub seller: Address,
    pub rwa_amount: i128,
    pub created_at: u64,
    pub duration_secs: u64,
    pub start_bps: u32,
    pub floor_bps: u32,
    pub status: OrderStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct QuoteResult {
    pub order_id: u64,
    pub oracle_price: i128,
    pub discount_bps: u32,
    pub unit_price: i128,
    pub quote_amount: i128,
    pub elapsed_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct FillReceipt {
    pub order_id: u64,
    pub seller: Address,
    pub taker: Address,
    pub rwa_amount: i128,
    pub quote_amount: i128,
    pub discount_bps: u32,
    pub filled_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CircuitBreakerReport {
    pub status: ProtocolStatus,
    pub recorded_rwa_balance: i128,
    pub actual_rwa_balance: i128,
    pub deficit: i128,
    pub tripped: bool,
    pub checked_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ProtocolState {
    pub status: ProtocolStatus,
    pub recorded_rwa_balance: i128,
    pub actual_rwa_balance: i128,
    pub deficit: i128,
    pub order_count: u64,
    pub allowlist_enabled: bool,
    pub last_trip_at: u64,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum SettlementError {
    Unauthorized = 1,
    ProtocolFrozen = 2,
    ReserveDeficitDetected = 3,
    InvalidAmount = 4,
    InvalidDuration = 5,
    OrderNotFound = 6,
    OrderNotOpen = 7,
    TakerNotAllowlisted = 8,
    SlippageExceeded = 9,
    OracleUnavailable = 10,
    Overflow = 11,
}

#[contracttype]
pub enum DataKey {
    Admin,
    Config,
    Status,
    RecordedRwaBalance,
    Deficit,
    LastTripAt,
    NextOrderId,
    Order(u64),
    AllowedLp(Address),
}

// --- Events ---

#[contractevent(topics = ["exit_open"])]
pub struct ExitOpened {
    #[topic]
    pub order_id: u64,
    pub seller: Address,
    pub rwa_amount: i128,
    pub duration_secs: u64,
    pub created_at: u64,
}

#[contractevent(topics = ["exit_fill"])]
pub struct ExitFilled {
    #[topic]
    pub order_id: u64,
    pub seller: Address,
    pub taker: Address,
    pub rwa_amount: i128,
    pub quote_amount: i128,
    pub discount_bps: u32,
}

#[contractevent(topics = ["exit_cncl"])]
pub struct ExitCancelled {
    #[topic]
    pub order_id: u64,
    pub seller: Address,
    pub rwa_amount: i128,
}

#[contractevent(topics = ["cb_trip"])]
pub struct CircuitBreakerTripped {
    pub recorded_rwa: i128,
    pub actual_rwa: i128,
    pub deficit: i128,
    pub tripped_at: u64,
}

#[contractevent(topics = ["cb_resm"])]
pub struct ProtocolResumed {
    pub recorded_rwa: i128,
    pub actual_rwa: i128,
    pub resumed_at: u64,
}

#[contractevent(topics = ["lp_allow"])]
pub struct LpAllowlistUpdated {
    #[topic]
    pub lp: Address,
    pub allowed: bool,
}

// --- Internal Helpers ---

fn get_config(env: &Env) -> SettlementConfig {
    env.storage()
        .instance()
        .get(&DataKey::Config)
        .expect("config not initialized")
}

fn get_status(env: &Env) -> ProtocolStatus {
    env.storage()
        .instance()
        .get(&DataKey::Status)
        .unwrap_or(ProtocolStatus::Active)
}

fn get_recorded_balance(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&DataKey::RecordedRwaBalance)
        .unwrap_or(0)
}

fn get_actual_balance(env: &Env, config: &SettlementConfig) -> i128 {
    let rwa_client = token::Client::new(env, &config.rwa_token);
    rwa_client.balance(&env.current_contract_address())
}

fn require_admin(env: &Env) -> Result<(), SettlementError> {
    let admin: Address = env
        .storage()
        .instance()
        .get(&DataKey::Admin)
        .ok_or(SettlementError::Unauthorized)?;
    admin.require_auth();
    Ok(())
}

fn require_active(env: &Env) -> Result<(), SettlementError> {
    if get_status(env) == ProtocolStatus::Frozen {
        return Err(SettlementError::ProtocolFrozen);
    }
    Ok(())
}

fn require_solvency(env: &Env, config: &SettlementConfig) -> Result<(), SettlementError> {
    let recorded = get_recorded_balance(env);
    let actual = get_actual_balance(env, config);
    if actual < recorded {
        return Err(SettlementError::ReserveDeficitDetected);
    }
    Ok(())
}

#[contract]
pub struct SluiceSettlement;

#[contractimpl]
impl SluiceSettlement {
    pub fn __constructor(env: Env, admin: Address, config: SettlementConfig) {
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Config, &config);
        env.storage()
            .instance()
            .set(&DataKey::Status, &ProtocolStatus::Active);
        env.storage()
            .instance()
            .set(&DataKey::RecordedRwaBalance, &0_i128);
        env.storage().instance().set(&DataKey::Deficit, &0_i128);
        env.storage().instance().set(&DataKey::LastTripAt, &0_u64);
        env.storage().instance().set(&DataKey::NextOrderId, &1_u64);
    }

    pub fn open_exit(
        env: Env,
        seller: Address,
        rwa_amount: i128,
        duration_secs: u64,
    ) -> Result<u64, SettlementError> {
        seller.require_auth();
        require_active(&env)?;

        if rwa_amount <= 0 {
            return Err(SettlementError::InvalidAmount);
        }
        if !(MIN_DURATION_SECS..=MAX_DURATION_SECS).contains(&duration_secs) {
            return Err(SettlementError::InvalidDuration);
        }

        let config = get_config(&env);
        require_solvency(&env, &config)?;
        let recorded = get_recorded_balance(&env);

        let rwa_client = token::Client::new(&env, &config.rwa_token);
        rwa_client.transfer(&seller, &env.current_contract_address(), &rwa_amount);

        let new_recorded = recorded
            .checked_add(rwa_amount)
            .ok_or(SettlementError::Overflow)?;
        env.storage()
            .instance()
            .set(&DataKey::RecordedRwaBalance, &new_recorded);

        let order_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextOrderId)
            .unwrap_or(1);
        let next_id = order_id.checked_add(1).ok_or(SettlementError::Overflow)?;
        env.storage().instance().set(&DataKey::NextOrderId, &next_id);

        let created_at = env.ledger().timestamp();
        let order = ExitOrder {
            order_id,
            seller: seller.clone(),
            rwa_amount,
            created_at,
            duration_secs,
            start_bps: START_BPS,
            floor_bps: FLOOR_BPS,
            status: OrderStatus::Open,
        };
        env.storage()
            .persistent()
            .set(&DataKey::Order(order_id), &order);

        ExitOpened {
            order_id,
            seller,
            rwa_amount,
            duration_secs,
            created_at,
        }
        .publish(&env);

        Ok(order_id)
    }

    pub fn current_price(env: Env, order_id: u64) -> Result<QuoteResult, SettlementError> {
        let order: ExitOrder = env
            .storage()
            .persistent()
            .get(&DataKey::Order(order_id))
            .ok_or(SettlementError::OrderNotFound)?;

        let config = get_config(&env);
        let adapter_client = PriceAdapterClient::new(&env, &config.price_adapter);
        let validated = adapter_client
            .try_get_price()
            .map_err(|_| SettlementError::OracleUnavailable)?
            .map_err(|_| SettlementError::OracleUnavailable)?;

        if validated.price <= 0 {
            return Err(SettlementError::OracleUnavailable);
        }

        let now = env.ledger().timestamp();
        let elapsed_secs = now.saturating_sub(order.created_at);

        let discount_bps = if elapsed_secs >= order.duration_secs {
            order.floor_bps
        } else {
            let spread = (order.start_bps - order.floor_bps) as u128;
            let decay = (spread * elapsed_secs as u128) / (order.duration_secs as u128);
            let decayed = order.start_bps.saturating_sub(decay as u32);
            if decayed < order.floor_bps {
                order.floor_bps
            } else {
                decayed
            }
        };

        let unit_price = validated
            .price
            .checked_mul(discount_bps as i128)
            .ok_or(SettlementError::Overflow)?
            .checked_div(BPS_DENOMINATOR)
            .ok_or(SettlementError::Overflow)?;

        let quote_amount = order
            .rwa_amount
            .checked_mul(unit_price)
            .ok_or(SettlementError::Overflow)?
            .checked_div(PRICE_SCALE)
            .ok_or(SettlementError::Overflow)?;

        Ok(QuoteResult {
            order_id,
            oracle_price: validated.price,
            discount_bps,
            unit_price,
            quote_amount,
            elapsed_secs,
        })
    }

    pub fn fill_exit(
        env: Env,
        order_id: u64,
        taker: Address,
        max_quote_amount: i128,
    ) -> Result<FillReceipt, SettlementError> {
        taker.require_auth();
        require_active(&env)?;

        let config = get_config(&env);
        require_solvency(&env, &config)?;

        let mut order: ExitOrder = env
            .storage()
            .persistent()
            .get(&DataKey::Order(order_id))
            .ok_or(SettlementError::OrderNotFound)?;

        if order.status != OrderStatus::Open {
            return Err(SettlementError::OrderNotOpen);
        }

        if config.allowlist_enabled {
            let allowed: bool = env
                .storage()
                .persistent()
                .get(&DataKey::AllowedLp(taker.clone()))
                .unwrap_or(false);
            if !allowed {
                return Err(SettlementError::TakerNotAllowlisted);
            }
        }

        let quote = Self::current_price(env.clone(), order_id)?;
        if quote.quote_amount <= 0 {
            return Err(SettlementError::InvalidAmount);
        }
        if quote.quote_amount > max_quote_amount {
            return Err(SettlementError::SlippageExceeded);
        }

        // 1-tx atomic settlement immune to ledger-close timestamp jitter:
        // Pull deterministic max_quote_amount from taker (matches signed Soroban auth tree),
        // forward exact decayed quote_amount to seller, and refund any surplus back to taker.
        // Net USDC balance retained by contract is strictly 0.
        let self_addr = env.current_contract_address();
        let quote_client = token::Client::new(&env, &config.quote_token);
        quote_client.transfer(&taker, &self_addr, &max_quote_amount);
        quote_client.transfer(&self_addr, &order.seller, &quote.quote_amount);
        let refund = max_quote_amount
            .checked_sub(quote.quote_amount)
            .ok_or(SettlementError::Overflow)?;
        if refund > 0 {
            quote_client.transfer(&self_addr, &taker, &refund);
        }

        let rwa_client = token::Client::new(&env, &config.rwa_token);
        rwa_client.transfer(&self_addr, &taker, &order.rwa_amount);

        let recorded = get_recorded_balance(&env);
        let new_recorded = recorded
            .checked_sub(order.rwa_amount)
            .ok_or(SettlementError::Overflow)?;
        env.storage()
            .instance()
            .set(&DataKey::RecordedRwaBalance, &new_recorded);

        order.status = OrderStatus::Filled;
        env.storage()
            .persistent()
            .set(&DataKey::Order(order_id), &order);

        let filled_at = env.ledger().timestamp();
        ExitFilled {
            order_id,
            seller: order.seller.clone(),
            taker: taker.clone(),
            rwa_amount: order.rwa_amount,
            quote_amount: quote.quote_amount,
            discount_bps: quote.discount_bps,
        }
        .publish(&env);

        Ok(FillReceipt {
            order_id,
            seller: order.seller,
            taker,
            rwa_amount: order.rwa_amount,
            quote_amount: quote.quote_amount,
            discount_bps: quote.discount_bps,
            filled_at,
        })
    }

    pub fn cancel_exit(env: Env, order_id: u64) -> Result<(), SettlementError> {
        let mut order: ExitOrder = env
            .storage()
            .persistent()
            .get(&DataKey::Order(order_id))
            .ok_or(SettlementError::OrderNotFound)?;

        order.seller.require_auth();
        require_active(&env)?;

        if order.status != OrderStatus::Open {
            return Err(SettlementError::OrderNotOpen);
        }

        let config = get_config(&env);
        require_solvency(&env, &config)?;

        let recorded = get_recorded_balance(&env);
        let new_recorded = recorded
            .checked_sub(order.rwa_amount)
            .ok_or(SettlementError::Overflow)?;
        env.storage()
            .instance()
            .set(&DataKey::RecordedRwaBalance, &new_recorded);

        order.status = OrderStatus::Cancelled;
        env.storage()
            .persistent()
            .set(&DataKey::Order(order_id), &order);

        let rwa_client = token::Client::new(&env, &config.rwa_token);
        rwa_client.transfer(
            &env.current_contract_address(),
            &order.seller,
            &order.rwa_amount,
        );

        ExitCancelled {
            order_id,
            seller: order.seller,
            rwa_amount: order.rwa_amount,
        }
        .publish(&env);

        Ok(())
    }

    pub fn reconcile_and_trip(env: Env) -> CircuitBreakerReport {
        let config = get_config(&env);
        let recorded = get_recorded_balance(&env);
        let actual = get_actual_balance(&env, &config);
        let checked_at = env.ledger().timestamp();

        if actual < recorded {
            let deficit = recorded.saturating_sub(actual);
            env.storage()
                .instance()
                .set(&DataKey::Status, &ProtocolStatus::Frozen);
            env.storage().instance().set(&DataKey::Deficit, &deficit);
            env.storage()
                .instance()
                .set(&DataKey::LastTripAt, &checked_at);

            CircuitBreakerTripped {
                recorded_rwa: recorded,
                actual_rwa: actual,
                deficit,
                tripped_at: checked_at,
            }
            .publish(&env);

            CircuitBreakerReport {
                status: ProtocolStatus::Frozen,
                recorded_rwa_balance: recorded,
                actual_rwa_balance: actual,
                deficit,
                tripped: true,
                checked_at,
            }
        } else {
            CircuitBreakerReport {
                status: get_status(&env),
                recorded_rwa_balance: recorded,
                actual_rwa_balance: actual,
                deficit: 0,
                tripped: false,
                checked_at,
            }
        }
    }

    pub fn resume_after_reconciliation(env: Env) -> Result<(), SettlementError> {
        require_admin(&env)?;
        let config = get_config(&env);
        let recorded = get_recorded_balance(&env);
        let actual = get_actual_balance(&env, &config);

        if actual < recorded {
            return Err(SettlementError::ReserveDeficitDetected);
        }

        env.storage()
            .instance()
            .set(&DataKey::Status, &ProtocolStatus::Active);
        env.storage().instance().set(&DataKey::Deficit, &0_i128);

        ProtocolResumed {
            recorded_rwa: recorded,
            actual_rwa: actual,
            resumed_at: env.ledger().timestamp(),
        }
        .publish(&env);

        Ok(())
    }

    pub fn set_allowlist_mode(env: Env, enabled: bool) -> Result<(), SettlementError> {
        require_admin(&env)?;
        let mut config = get_config(&env);
        config.allowlist_enabled = enabled;
        env.storage().instance().set(&DataKey::Config, &config);
        Ok(())
    }

    pub fn set_lp_allowlist(env: Env, lp: Address, allowed: bool) -> Result<(), SettlementError> {
        require_admin(&env)?;
        env.storage()
            .persistent()
            .set(&DataKey::AllowedLp(lp.clone()), &allowed);
        LpAllowlistUpdated { lp, allowed }.publish(&env);
        Ok(())
    }

    pub fn get_order(env: Env, order_id: u64) -> Option<ExitOrder> {
        env.storage().persistent().get(&DataKey::Order(order_id))
    }

    pub fn get_protocol_state(env: Env) -> ProtocolState {
        let config = get_config(&env);
        let status = get_status(&env);
        let recorded_rwa_balance = get_recorded_balance(&env);
        let actual_rwa_balance = get_actual_balance(&env, &config);
        let stored_deficit: i128 = env
            .storage()
            .instance()
            .get(&DataKey::Deficit)
            .unwrap_or(0);
        let live_deficit = if actual_rwa_balance < recorded_rwa_balance {
            recorded_rwa_balance - actual_rwa_balance
        } else {
            0
        };
        let deficit = if live_deficit > stored_deficit {
            live_deficit
        } else {
            stored_deficit
        };
        let next_order_id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextOrderId)
            .unwrap_or(1);
        let last_trip_at: u64 = env
            .storage()
            .instance()
            .get(&DataKey::LastTripAt)
            .unwrap_or(0);

        ProtocolState {
            status,
            recorded_rwa_balance,
            actual_rwa_balance,
            deficit,
            order_count: next_order_id.saturating_sub(1),
            allowlist_enabled: config.allowlist_enabled,
            last_trip_at,
        }
    }
}

#[cfg(test)]
mod test;
