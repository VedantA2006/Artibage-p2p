"""SQLAlchemy database models for Elvaris Arbitrage Terminal."""
from __future__ import annotations

from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Exchange(Base):
    __tablename__ = "exchanges"

    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(40), unique=True, nullable=False, index=True)
    name = Column(String(100), nullable=False)
    category = Column(String(30), nullable=False)  # p2p_global, indian_exchange, alt_source
    website_url = Column(String(255), default="")
    p2p_url = Column(String(255), default="")
    fiu_registered = Column(String(40), default="Unknown")  # Registered, Not verified, Domestic, Offshore
    india_eligible = Column(String(40), default="Verify")
    supports_inr_p2p = Column(Boolean, default=False)
    supports_inr_spot = Column(Boolean, default=False)
    supports_crypto_withdrawal = Column(Boolean, default=True)
    public_api_available = Column(Boolean, default=False)
    p2p_api_type = Column(String(50), default="manual_import")  # public_web, official_auth, spot_only, manual_import
    requires_merchant_approval = Column(Boolean, default=False)
    requires_auth_for_p2p = Column(Boolean, default=False)
    websocket_supported = Column(Boolean, default=False)
    rate_limit_note = Column(String(255), default="")
    docs_url = Column(String(255), default="")
    limitations = Column(Text, default="")
    verified_date = Column(String(20), default="2026-12-28")
    redistribution_note = Column(String(255), default="Personal local research use only")
    status = Column(String(40), default="disconnected")  # connected, manual_only, unsupported, auth_required, rate_limited, error, disconnected
    enabled = Column(Boolean, default=True)
    poll_interval_seconds = Column(Integer, default=30)
    last_success_at = Column(DateTime(timezone=True), nullable=True)
    last_error_at = Column(DateTime(timezone=True), nullable=True)
    last_error = Column(Text, default="")
    last_latency_ms = Column(Integer, nullable=True)
    ads_collected_last = Column(Integer, default=0)


class ApiCredential(Base):
    __tablename__ = "api_credentials"

    id = Column(Integer, primary_key=True, index=True)
    exchange_code = Column(String(40), ForeignKey("exchanges.code"), unique=True, nullable=False)
    api_key_enc = Column(Text, default="")
    api_secret_enc = Column(Text, default="")
    passphrase_enc = Column(Text, default="")
    permissions = Column(String(80), default="read_only")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class P2PAdvertisement(Base):
    __tablename__ = "p2p_advertisements"

    id = Column(Integer, primary_key=True, index=True)
    exchange_code = Column(String(40), nullable=False, index=True)
    adv_id = Column(String(120), nullable=False)
    merchant_id = Column(String(120), default="")
    merchant_name = Column(String(150), default="", index=True)
    asset = Column(String(20), default="USDT", index=True)
    fiat = Column(String(10), default="INR", index=True)
    # Direction from the USER's perspective: BUY = user buys USDT, SELL = user sells USDT
    direction = Column(String(10), nullable=False, index=True)
    price = Column(String(40), nullable=False)  # Decimal string
    available_qty = Column(String(40), default="0")
    min_order_fiat = Column(String(40), default="0")
    max_order_fiat = Column(String(40), default="0")
    payment_methods = Column(Text, default="[]")  # JSON list
    is_verified_merchant = Column(Boolean, default=False)
    completed_orders = Column(Integer, default=0)
    completion_rate = Column(Float, default=0.0)
    positive_feedback = Column(Float, default=0.0)
    avg_release_minutes = Column(Float, nullable=True)
    avg_pay_minutes = Column(Float, nullable=True)
    terms = Column(Text, default="")
    adv_url = Column(String(500), default="")
    data_source = Column(String(30), default="live")  # live, delayed, cached, manual, simulated
    source_timestamp = Column(DateTime(timezone=True), nullable=True)
    fetched_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    is_active = Column(Boolean, default=True, index=True)
    restrictions = Column(Text, default="")

    __table_args__ = (
        UniqueConstraint("exchange_code", "adv_id", "direction", name="uq_adv_exchange_id_dir"),
        Index("ix_adv_lookup", "exchange_code", "asset", "fiat", "direction", "is_active"),
    )


class MarketQuoteSnapshot(Base):
    __tablename__ = "market_quote_snapshots"

    id = Column(Integer, primary_key=True, index=True)
    exchange_code = Column(String(40), nullable=False, index=True)
    market_type = Column(String(20), default="p2p")  # p2p, spot
    asset = Column(String(20), default="USDT")
    fiat = Column(String(10), default="INR")
    best_buy_price = Column(String(40), nullable=True)  # Lowest price to buy USDT
    best_sell_price = Column(String(40), nullable=True)  # Highest price to sell USDT
    mid_price = Column(String(40), nullable=True)
    buy_liquidity_usdt = Column(String(40), default="0")
    sell_liquidity_usdt = Column(String(40), default="0")
    buy_ad_count = Column(Integer, default=0)
    sell_ad_count = Column(Integer, default=0)
    data_source = Column(String(30), default="live")
    recorded_at = Column(DateTime(timezone=True), default=utcnow, index=True)


class SpotTicker(Base):
    __tablename__ = "spot_tickers"

    id = Column(Integer, primary_key=True, index=True)
    exchange_code = Column(String(40), nullable=False, index=True)
    symbol = Column(String(30), nullable=False, index=True)
    bid = Column(String(40), default="0")
    ask = Column(String(40), default="0")
    last_price = Column(String(40), default="0")
    high_24h = Column(String(40), default="0")
    low_24h = Column(String(40), default="0")
    volume_24h = Column(String(40), default="0")
    change_24h_pct = Column(String(20), default="0")
    data_source = Column(String(30), default="live")
    fetched_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    __table_args__ = (UniqueConstraint("exchange_code", "symbol", name="uq_spot_exchange_symbol"),)


class NetworkFee(Base):
    __tablename__ = "network_fees"

    id = Column(Integer, primary_key=True, index=True)
    exchange_code = Column(String(40), nullable=False, index=True)
    asset = Column(String(20), default="USDT")
    network = Column(String(30), nullable=False, index=True)  # TRC20, BEP20, ERC20, Polygon, Solana, TON, Arbitrum, Optimism, Avalanche
    withdrawal_fee = Column(String(40), default="1.0")
    deposit_fee = Column(String(40), default="0.0")
    min_withdrawal = Column(String(40), default="10.0")
    min_deposit = Column(String(40), default="1.0")
    deposit_enabled = Column(Boolean, default=True)
    withdrawal_enabled = Column(Boolean, default=True)
    estimated_minutes = Column(Integer, default=5)
    required_confirmations = Column(Integer, default=1)
    source = Column(String(50), default="manual_estimate")  # live_api, manual_estimate
    verified_at = Column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (UniqueConstraint("exchange_code", "asset", "network", name="uq_netfee_ex_asset_net"),)


class ArbitrageOpportunity(Base):
    __tablename__ = "arbitrage_opportunities"

    id = Column(Integer, primary_key=True, index=True)
    route_key = Column(String(160), nullable=False, index=True)
    buy_exchange = Column(String(40), nullable=False)
    sell_exchange = Column(String(40), nullable=False)
    strategy = Column(String(40), default="p2p_to_p2p")  # p2p_to_p2p, same_exchange_p2p, spot_to_p2p, p2p_to_spot
    buy_adv_id = Column(String(120), default="")
    sell_adv_id = Column(String(120), default="")
    buy_merchant = Column(String(150), default="")
    sell_merchant = Column(String(150), default="")
    buy_price = Column(String(40), nullable=False)
    sell_price = Column(String(40), nullable=False)
    deployable_capital_inr = Column(String(40), nullable=False)
    usdt_purchased = Column(String(40), nullable=False)
    network = Column(String(30), default="")
    withdrawal_fee_usdt = Column(String(40), default="0")
    gross_spread_inr = Column(String(40), default="0")
    gross_spread_pct = Column(String(40), default="0")
    economic_profit_inr = Column(String(40), default="0")
    estimated_tax_inr = Column(String(40), default="0")
    tds_withheld_inr = Column(String(40), default="0")
    after_tax_profit_inr = Column(String(40), default="0")
    net_roi_pct = Column(String(40), default="0")
    classification = Column(String(40), default="potentially_executable")
    score = Column(Float, default=0.0)
    data_age_seconds = Column(Integer, default=0)
    details_json = Column(Text, default="{}")
    started_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    last_seen_at = Column(DateTime(timezone=True), default=utcnow)
    ended_at = Column(DateTime(timezone=True), nullable=True)
    is_active = Column(Boolean, default=True, index=True)


class MerchantProfile(Base):
    __tablename__ = "merchant_profiles"

    id = Column(Integer, primary_key=True, index=True)
    exchange_code = Column(String(40), nullable=False, index=True)
    merchant_id = Column(String(120), default="")
    merchant_name = Column(String(150), nullable=False, index=True)
    is_verified = Column(Boolean, default=False)
    completed_orders = Column(Integer, default=0)
    completion_rate = Column(Float, default=0.0)
    positive_feedback = Column(Float, default=0.0)
    avg_release_minutes = Column(Float, nullable=True)
    avg_price_inr = Column(String(40), default="0")
    observations = Column(Integer, default=1)
    user_notes = Column(Text, default="")
    flagged = Column(Boolean, default=False)
    flag_reason = Column(String(255), default="")
    first_seen_at = Column(DateTime(timezone=True), default=utcnow)
    last_seen_at = Column(DateTime(timezone=True), default=utcnow)

    __table_args__ = (UniqueConstraint("exchange_code", "merchant_name", name="uq_merchant_ex_name"),)


class PortfolioBalance(Base):
    __tablename__ = "portfolio_balances"

    id = Column(Integer, primary_key=True, index=True)
    account_type = Column(String(30), nullable=False)  # bank, exchange, wallet, tds_receivable, merchant_deposit
    label = Column(String(120), nullable=False)
    exchange_code = Column(String(40), default="")
    asset = Column(String(20), nullable=False)  # INR, USDT, USDC, etc.
    balance = Column(String(40), default="0")
    reserved = Column(String(40), default="0")
    pending_in = Column(String(40), default="0")
    pending_out = Column(String(40), default="0")
    source = Column(String(20), default="manual")  # manual, api_readonly
    notes = Column(Text, default="")
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class TradeJournalEntry(Base):
    __tablename__ = "trade_journal"

    id = Column(Integer, primary_key=True, index=True)
    trade_uid = Column(String(40), unique=True, nullable=False, index=True)
    ledger_type = Column(String(20), default="real")  # real, simulated
    buy_exchange = Column(String(40), nullable=False)
    sell_exchange = Column(String(40), nullable=False)
    buy_merchant = Column(String(150), default="")
    sell_merchant = Column(String(150), default="")
    buy_timestamp = Column(DateTime(timezone=True), default=utcnow)
    sell_timestamp = Column(DateTime(timezone=True), default=utcnow)
    buy_rate_inr = Column(String(40), nullable=False)
    sell_rate_inr = Column(String(40), nullable=False)
    usdt_qty = Column(String(40), nullable=False)
    network = Column(String(30), default="")
    transfer_fee_usdt = Column(String(40), default="0")
    trading_fees_inr = Column(String(40), default="0")
    inr_spent = Column(String(40), nullable=False)
    inr_received = Column(String(40), nullable=False)
    tds_withheld_inr = Column(String(40), default="0")
    taxable_gain_inr = Column(String(40), default="0")
    economic_profit_inr = Column(String(40), default="0")
    estimated_tax_inr = Column(String(40), default="0")
    after_tax_profit_inr = Column(String(40), default="0")
    tx_hash = Column(String(150), default="")
    order_ref = Column(String(150), default="")
    bank_ref = Column(String(150), default="")
    notes = Column(Text, default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)


class BankTransaction(Base):
    __tablename__ = "bank_transactions"

    id = Column(Integer, primary_key=True, index=True)
    tx_date = Column(DateTime(timezone=True), default=utcnow, index=True)
    direction = Column(String(10), nullable=False)  # in, out
    amount_inr = Column(String(40), nullable=False)
    payment_method = Column(String(30), default="IMPS")
    bank_label = Column(String(100), default="Primary Bank")
    exchange_code = Column(String(40), default="")
    merchant_name = Column(String(150), default="")
    order_ref = Column(String(120), default="")
    utr_ref = Column(String(120), default="")
    settlement_status = Column(String(30), default="settled")
    usdt_qty = Column(String(40), default="0")
    tds_amount_inr = Column(String(40), default="0")
    reconciliation_status = Column(String(30), default="unreconciled")  # reconciled, unreconciled, pending
    notes = Column(Text, default="")


class AlertRule(Base):
    __tablename__ = "alert_rules"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    condition_type = Column(String(50), nullable=False)  # net_profit_gt, roi_gt, buy_price_lt, sell_price_gt, route_profitable
    threshold = Column(String(40), nullable=False)
    exchange_filter = Column(String(80), default="")
    enabled = Column(Boolean, default=True)
    cooldown_seconds = Column(Integer, default=300)
    notify_in_app = Column(Boolean, default=True)
    notify_telegram = Column(Boolean, default=False)
    notify_email = Column(Boolean, default=False)
    last_triggered_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class AlertHistory(Base):
    __tablename__ = "alert_history"

    id = Column(Integer, primary_key=True, index=True)
    rule_id = Column(Integer, ForeignKey("alert_rules.id"), nullable=True)
    title = Column(String(150), nullable=False)
    message = Column(Text, nullable=False)
    severity = Column(String(20), default="info")  # info, success, warning, critical
    dedup_key = Column(String(160), default="", index=True)
    acknowledged = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)


class UserSetting(Base):
    __tablename__ = "user_settings"

    key = Column(String(80), primary_key=True)
    value = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SystemLog(Base):
    __tablename__ = "system_logs"

    id = Column(Integer, primary_key=True, index=True)
    level = Column(String(20), default="INFO", index=True)
    component = Column(String(60), default="system", index=True)
    message = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)
