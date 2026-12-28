"""Tests for counterparty BTC balance and trading restriction filtering."""
from datetime import datetime, timezone
from decimal import Decimal

from app.arbitrage.engine import (
    ad_matches_conditions,
    parse_restrictions,
    scan_arbitrage_opportunities,
)


def test_restrictions_filtering_no_conditions_and_max_btc():
    now = datetime.now(timezone.utc)
    btc_gated = '{"has_conditions": true, "min_btc": 0.05, "min_reg_days": 90, "summary": ["Min 0.05 BTC", "Reg ≥ 90d"]}'
    small_btc_gated = '{"has_conditions": true, "min_btc": 0.01, "min_reg_days": 30, "summary": ["Min 0.01 BTC", "Reg ≥ 30d"]}'
    unrestricted = '{"has_conditions": false, "min_btc": 0.0, "min_reg_days": 0, "summary": []}'

    assert parse_restrictions(btc_gated)["min_btc"] == 0.05
    assert ad_matches_conditions(btc_gated, no_conditions_only=True) is False
    assert ad_matches_conditions(unrestricted, no_conditions_only=True) is True
    assert ad_matches_conditions(btc_gated, max_btc=0.02) is False
    assert ad_matches_conditions(small_btc_gated, max_btc=0.02) is True
    assert ad_matches_conditions(btc_gated, max_btc=0.05) is True

    buy_ads = [{
        "exchange_code": "binance", "adv_id": "b1", "merchant_name": "OpenBuy",
        "price": "100", "available_qty": "2000", "min_order_fiat": "1000", "max_order_fiat": "200000",
        "payment_methods": ["UPI"], "is_verified_merchant": True, "completed_orders": 500, "completion_rate": 99.0,
        "adv_url": "", "data_source": "live", "fetched_at": now, "restrictions": unrestricted,
    }]
    sell_ads = [
        {
            "exchange_code": "binance", "adv_id": "s_high_btc", "merchant_name": "WhaleOnly",
            "price": "105", "available_qty": "2000", "min_order_fiat": "1000", "max_order_fiat": "200000",
            "payment_methods": ["UPI"], "is_verified_merchant": True, "completed_orders": 500, "completion_rate": 99.0,
            "adv_url": "", "data_source": "live", "fetched_at": now, "restrictions": btc_gated,
        },
        {
            "exchange_code": "binance", "adv_id": "s_open", "merchant_name": "OpenSell",
            "price": "103", "available_qty": "2000", "min_order_fiat": "1000", "max_order_fiat": "200000",
            "payment_methods": ["UPI"], "is_verified_merchant": True, "completed_orders": 500, "completion_rate": 99.0,
            "adv_url": "", "data_source": "live", "fetched_at": now, "restrictions": unrestricted,
        },
    ]

    all_opps = scan_arbitrage_opportunities(buy_ads, sell_ads, [], capital_inr=Decimal("10000"), now=now)
    assert len(all_opps) == 2

    open_opps = scan_arbitrage_opportunities(buy_ads, sell_ads, [], capital_inr=Decimal("10000"), no_conditions_only=True, now=now)
    assert len(open_opps) == 1
    assert open_opps[0]["sell_merchant"] == "OpenSell"

    btc_001_opps = scan_arbitrage_opportunities(buy_ads, sell_ads, [], capital_inr=Decimal("10000"), max_btc=0.01, now=now)
    assert len(btc_001_opps) == 1
    assert btc_001_opps[0]["sell_merchant"] == "OpenSell"
