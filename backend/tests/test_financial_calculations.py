"""Mandatory financial calculation test cases for Elvaris Arbitrage Terminal."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app.arbitrage.engine import (
    calculate_profitability,
    scan_arbitrage_opportunities,
    validate_buy_quantity_min_order,
    validate_order_for_capital,
)
from app.backtesting.engine import (
    allocate_non_overlapping_liquidity,
    evaluate_delayed_execution,
)
from app.fees.optimizer import find_compatible_networks
from app.tax.engine import TaxConfig, estimate_vda_tax


def test_case_1_minimum_order_rejection():
    """Price ₹99.73, qty 100 USDT, min order ₹10,000 -> cost ₹9,973 -> REJECT."""
    ok, cost, reason = validate_buy_quantity_min_order(
        qty_usdt=Decimal("100"),
        price_inr=Decimal("99.73"),
        min_order_fiat=Decimal("10000"),
    )
    assert ok is False
    assert cost == Decimal("9973.00")
    assert "below minimum" in reason.lower()


def test_case_2_valid_minimum_purchase():
    """Capital ₹10,000, price ₹99.73 -> ~100.27073 USDT before fees."""
    res = calculate_profitability(
        capital_inr=Decimal("10000"),
        buy_price_inr=Decimal("99.73"),
        sell_price_inr=Decimal("104"),
        withdrawal_fee_usdt=Decimal("0"),
    )
    assert res.gross_usdt_purchased == Decimal("100.27073")


def test_case_3_cross_exchange_transfer():
    """Capital ₹10,000, buy ₹99.73, wd fee 0.01 USDT, sell ₹104 -> ~100.26073 USDT, ~₹10,427.12, profit ~₹427.12."""
    res = calculate_profitability(
        capital_inr=Decimal("10000"),
        buy_price_inr=Decimal("99.73"),
        sell_price_inr=Decimal("104"),
        withdrawal_fee_usdt=Decimal("0.01"),
        tax_config=TaxConfig(tds_applicable=True),
    )
    assert res.net_usdt_received == Decimal("100.26073")
    assert res.gross_sale_proceeds_inr == Decimal("10427.12")
    assert res.economic_profit_before_tax_inr == Decimal("427.12")


def test_case_4_tds_accounting_not_double_counted():
    """TDS reduces immediate cash receipt, NOT added as a second permanent expense on top of income tax."""
    tax_res = estimate_vda_tax(
        cost_of_acquisition_inr=Decimal("10000"),
        gross_sale_proceeds_inr=Decimal("10427.12"),
        config=TaxConfig(vda_tax_rate=Decimal("0.30"), cess_rate=Decimal("0.04"), tds_rate=Decimal("0.01"), tds_applicable=True),
    )
    assert tax_res.tds_withheld == Decimal("104.27")
    assert tax_res.final_tax_liability == Decimal("133.26")
    # Net payable after TDS credit = final_tax - tds_withheld (NOT final_tax + tds_withheld)
    assert tax_res.net_tax_payable_after_tds == Decimal("28.99")

    prof = calculate_profitability(
        capital_inr=Decimal("10000"),
        buy_price_inr=Decimal("99.73"),
        sell_price_inr=Decimal("104"),
        withdrawal_fee_usdt=Decimal("0.01"),
        tax_config=TaxConfig(tds_applicable=True),
    )
    # After-tax profit = economic_profit - final_tax_liability (TDS NOT subtracted permanently)
    assert prof.after_tax_profit_inr == prof.economic_profit_before_tax_inr - prof.estimated_final_tax_inr
    # Immediate cash = proceeds - tds_withheld
    assert prof.immediate_bank_receipt_inr == prof.gross_sale_proceeds_inr - prof.tds_withheld_inr


def test_case_5_incompatible_order_limits():
    """Capital ₹1,00,000, selling ad min ₹2,00,000 -> REJECT."""
    ok, reason = validate_order_for_capital(
        capital_inr=Decimal("100000"),
        price=Decimal("102"),
        available_qty=Decimal("5000"),
        min_order_fiat=Decimal("200000"),
        max_order_fiat=Decimal("500000"),
    )
    assert ok is False
    assert "below minimum" in reason.lower()


def test_case_6_incompatible_blockchain():
    """Buy exchange only supports TRC20; sell exchange only supports ERC20 -> reject route."""
    rows = [
        {"exchange_code": "ex_a", "network": "TRC20", "withdrawal_fee": "1", "deposit_fee": "0", "min_withdrawal": "10", "min_deposit": "1", "withdrawal_enabled": True, "deposit_enabled": True, "estimated_minutes": 3, "required_confirmations": 1, "source": "manual_estimate"},
        {"exchange_code": "ex_b", "network": "ERC20", "withdrawal_fee": "3", "deposit_fee": "0", "min_withdrawal": "10", "min_deposit": "1", "withdrawal_enabled": True, "deposit_enabled": True, "estimated_minutes": 8, "required_confirmations": 12, "source": "manual_estimate"},
    ]
    compat = find_compatible_networks("ex_a", "ex_b", rows, Decimal("100"), Decimal("100"))
    assert len(compat) == 0


def test_case_7_stale_quotes_classified_and_excluded():
    """One quote older than max_quote_age_seconds -> classified as 'stale'."""
    now = datetime.now(timezone.utc)
    old_ts = now - timedelta(seconds=300)
    buy_ads = [{
        "exchange_code": "binance", "adv_id": "b1", "merchant_name": "M1",
        "price": "99", "available_qty": "2000", "min_order_fiat": "1000", "max_order_fiat": "200000",
        "payment_methods": ["UPI"], "is_verified_merchant": True, "completed_orders": 500, "completion_rate": 99.0,
        "adv_url": "", "data_source": "live", "fetched_at": old_ts,
    }]
    sell_ads = [{
        "exchange_code": "binance", "adv_id": "s1", "merchant_name": "M2",
        "price": "103", "available_qty": "2000", "min_order_fiat": "1000", "max_order_fiat": "200000",
        "payment_methods": ["UPI"], "is_verified_merchant": True, "completed_orders": 500, "completion_rate": 99.0,
        "adv_url": "", "data_source": "live", "fetched_at": now,
    }]
    opps = scan_arbitrage_opportunities(
        buy_ads, sell_ads, [], capital_inr=Decimal("100000"), max_quote_age_seconds=120, now=now
    )
    assert len(opps) == 1
    assert opps[0]["classification"] == "stale"


def test_case_8_transfer_delay_price_drop():
    """Selling price drops during settlement -> profit uses later settled sell price."""
    res = evaluate_delayed_execution(
        capital_inr=Decimal("10000"),
        buy_price=Decimal("100"),
        initial_sell_price=Decimal("103"),
        settled_sell_price=Decimal("99.50"),
        withdrawal_fee_usdt=Decimal("1"),
        transfer_minutes=5,
    )
    assert res.survived_delay is False
    assert res.economic_profit_inr < Decimal("0")


def test_case_9_duplicate_liquidity_prevented():
    """Two overlapping trades compete for 100 USDT liquidity -> second trade rejected."""
    reqs = [
        {"trade_id": "T1", "adv_id": "A1", "qty_usdt": "80"},
        {"trade_id": "T2", "adv_id": "A1", "qty_usdt": "50"},
    ]
    out = allocate_non_overlapping_liquidity(reqs, {"A1": Decimal("100")})
    assert out[0]["status"] == "filled"
    assert out[0]["allocated_qty"] == "80"
    assert out[1]["status"] == "partial"
    assert out[1]["allocated_qty"] == "20"


def test_case_10_negative_profit_unprofitable():
    """Transaction fees exceed spread -> economic profit negative."""
    res = calculate_profitability(
        capital_inr=Decimal("10000"),
        buy_price_inr=Decimal("100"),
        sell_price_inr=Decimal("100.50"),
        withdrawal_fee_usdt=Decimal("3.5"),
    )
    assert res.economic_profit_before_tax_inr < Decimal("0")
    assert res.taxable_gain_inr == Decimal("0.00")
    assert res.estimated_final_tax_inr == Decimal("0.00")
