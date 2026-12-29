"""High-precision Decimal arbitrage profitability and opportunity ranking engine.

All final financial calculations use Python Decimal — never binary float.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
import json
from typing import Any, Dict, List, Optional

from app.fees.optimizer import NetworkOption, pick_best_network
from app.tax.engine import TaxConfig, estimate_vda_tax

TWO_DP = Decimal("0.01")
FIVE_DP = Decimal("0.00001")
FOUR_DP = Decimal("0.0001")


def _q2(val: Decimal) -> Decimal:
    return val.quantize(TWO_DP, rounding=ROUND_HALF_UP)


def _q5(val: Decimal) -> Decimal:
    return val.quantize(FIVE_DP, rounding=ROUND_HALF_UP)


_PAYMENT_SYNONYMS: Dict[str, tuple[str, ...]] = {
    "upi": ("upi", "bhim"),
    "imps": ("imps",),
    "bank": ("bank transfer", "bankindia", "state bank", "neft", "rtgs"),
    "bank transfer": ("bank transfer", "bankindia", "state bank", "neft", "rtgs"),
    "neft": ("neft",),
    "rtgs": ("rtgs",),
    "paytm": ("paytm",),
    "phonepe": ("phonepe",),
    "google pay": ("google pay", "gpay"),
    "gpay": ("google pay", "gpay"),
    "erupee": ("erupee", "digital erupee"),
    "digital erupee": ("erupee", "digital erupee"),
    "cash deposit": ("cash deposit",),
    "cash deposit to bank": ("cash deposit",),
}


def ad_matches_payment(ad_methods: List[str], payment_filter: Optional[str]) -> bool:
    """Match an advertisement's payment methods against a single or comma-separated filter."""
    if not payment_filter or payment_filter.strip().lower() in ("", "all"):
        return True
    tokens = [t.strip().lower() for t in payment_filter.split(",") if t.strip()]
    if not tokens or "all" in tokens:
        return True
    methods_lower = [str(m).lower() for m in (ad_methods or [])]
    if not methods_lower:
        return False
    for token in tokens:
        synonyms = _PAYMENT_SYNONYMS.get(token, (token,))
        if any(any(syn in m for syn in synonyms) for m in methods_lower):
            return True
    return False


def parse_restrictions(raw: Any) -> Dict[str, Any]:
    """Parse structured counterparty restriction metadata from an ad."""
    default: Dict[str, Any] = {
        "has_conditions": False,
        "min_btc": 0.0,
        "min_reg_days": 0,
        "min_orders_30d": 0,
        "min_completion_30d": 0.0,
        "min_volume": 0.0,
        "extra_kyc": False,
        "auth_maker": False,
        "summary": [],
    }
    if not raw:
        return default
    data: Dict[str, Any] | None = None
    if isinstance(raw, dict):
        data = raw
    elif isinstance(raw, str):
        s = raw.strip()
        if s.startswith("{"):
            try:
                parsed = json.loads(s)
                if isinstance(parsed, dict):
                    data = parsed
            except Exception:
                data = None
        elif s:
            return {**default, "has_conditions": True, "summary": [s]}
    if not data:
        return default
    merged = {**default, **data}
    merged["min_btc"] = float(merged.get("min_btc") or 0.0)
    merged["min_reg_days"] = int(merged.get("min_reg_days") or 0)
    merged["min_orders_30d"] = int(merged.get("min_orders_30d") or 0)
    merged["min_completion_30d"] = float(merged.get("min_completion_30d") or 0.0)
    merged["has_conditions"] = bool(merged.get("has_conditions"))
    merged["summary"] = list(merged.get("summary") or [])
    return merged


def ad_matches_conditions(
    restrictions_raw: Any,
    no_conditions_only: bool = False,
    max_btc: Optional[float] = None,
) -> bool:
    """Return True if an ad passes user-selected counterparty condition filters."""
    parsed = parse_restrictions(restrictions_raw)
    if no_conditions_only and parsed["has_conditions"]:
        return False
    if max_btc is not None and parsed["min_btc"] > max_btc:
        return False
    return True


@dataclass
class ProfitabilityBreakdown:
    # Inputs
    capital_inr: Decimal
    buy_price_inr: Decimal
    sell_price_inr: Decimal
    buy_platform_fee_inr: Decimal
    payment_charge_inr: Decimal
    withdrawal_fee_usdt: Decimal
    deposit_fee_usdt: Decimal
    sell_platform_fee_inr: Decimal
    other_charges_inr: Decimal
    network: str
    estimated_transfer_minutes: int
    fee_source: str

    # Purchase
    gross_usdt_purchased: Decimal
    total_inr_spent: Decimal
    effective_buy_price: Decimal

    # Transfer
    net_usdt_received: Decimal

    # Sale
    gross_sale_proceeds_inr: Decimal
    total_transaction_charges_inr: Decimal
    immediate_bank_receipt_inr: Decimal

    # Profit & Tax
    gross_spread_per_usdt: Decimal
    gross_spread_pct: Decimal
    gross_trading_profit_inr: Decimal
    economic_profit_before_tax_inr: Decimal
    taxable_gain_inr: Decimal
    estimated_income_tax_inr: Decimal
    estimated_surcharge_inr: Decimal
    estimated_cess_inr: Decimal
    estimated_final_tax_inr: Decimal
    tds_withheld_inr: Decimal
    capital_blocked_in_tds_inr: Decimal
    after_tax_profit_inr: Decimal
    net_roi_pct: Decimal

    # Thresholds
    break_even_sell_price: Decimal
    max_affordable_buy_price: Decimal
    max_acceptable_withdrawal_fee_usdt: Decimal


def calculate_profitability(
    capital_inr: Decimal,
    buy_price_inr: Decimal,
    sell_price_inr: Decimal,
    withdrawal_fee_usdt: Decimal = Decimal("0"),
    deposit_fee_usdt: Decimal = Decimal("0"),
    buy_platform_fee_pct: Decimal = Decimal("0"),
    sell_platform_fee_pct: Decimal = Decimal("0"),
    payment_charge_inr: Decimal = Decimal("0"),
    other_charges_inr: Decimal = Decimal("0"),
    network: str = "INTERNAL",
    estimated_transfer_minutes: int = 0,
    fee_source: str = "manual_estimate",
    tax_config: TaxConfig | None = None,
) -> ProfitabilityBreakdown:
    """Exact Decimal profitability computation without double-counting fees or TDS."""
    if capital_inr <= Decimal("0") or buy_price_inr <= Decimal("0"):
        raise ValueError("capital_inr and buy_price_inr must be positive")

    cfg = tax_config or TaxConfig()

    # Purchase leg
    buy_fee_inr = capital_inr * buy_platform_fee_pct / Decimal("100")
    total_inr_spent = capital_inr + buy_fee_inr + payment_charge_inr
    usdt_purchased = capital_inr / buy_price_inr
    effective_buy_price = total_inr_spent / usdt_purchased

    # Transfer leg (crypto-denominated fees deducted once)
    total_crypto_fee = withdrawal_fee_usdt + deposit_fee_usdt
    net_usdt_received = usdt_purchased - total_crypto_fee
    if net_usdt_received < Decimal("0"):
        net_usdt_received = Decimal("0")

    # Sale leg
    gross_sale_proceeds = net_usdt_received * sell_price_inr
    sell_fee_inr = gross_sale_proceeds * sell_platform_fee_pct / Decimal("100")
    crypto_fee_value_inr = total_crypto_fee * sell_price_inr
    total_charges_inr = buy_fee_inr + payment_charge_inr + crypto_fee_value_inr + sell_fee_inr + other_charges_inr

    # Profit before tax
    gross_spread = sell_price_inr - buy_price_inr
    gross_spread_pct = (gross_spread / buy_price_inr) * Decimal("100")
    gross_trading_profit = gross_sale_proceeds - capital_inr
    economic_profit = gross_sale_proceeds - total_inr_spent - sell_fee_inr - other_charges_inr

    # Tax & TDS (separate accounting!)
    tax_res = estimate_vda_tax(
        cost_of_acquisition_inr=total_inr_spent,
        gross_sale_proceeds_inr=gross_sale_proceeds,
        deductible_expenses_inr=sell_fee_inr + other_charges_inr,
        config=cfg,
    )

    immediate_bank_receipt = gross_sale_proceeds - sell_fee_inr - other_charges_inr - tax_res.tds_withheld
    after_tax_profit = economic_profit - tax_res.final_tax_liability
    net_roi_pct = (after_tax_profit / total_inr_spent) * Decimal("100")

    # Break-even metrics
    break_even_sell = (
        (total_inr_spent + other_charges_inr) / (net_usdt_received * (Decimal("1") - sell_platform_fee_pct / Decimal("100")))
        if net_usdt_received > Decimal("0") and sell_platform_fee_pct < Decimal("100")
        else Decimal("0")
    )
    max_buy = (
        (capital_inr * sell_price_inr) / (total_inr_spent + other_charges_inr + sell_fee_inr + total_crypto_fee * sell_price_inr)
        if (total_inr_spent + other_charges_inr + sell_fee_inr + total_crypto_fee * sell_price_inr) > Decimal("0")
        else Decimal("0")
    )
    max_wd_fee = (
        economic_profit / sell_price_inr
        if (sell_price_inr > Decimal("0") and economic_profit > Decimal("0"))
        else Decimal("0")
    )

    return ProfitabilityBreakdown(
        capital_inr=_q2(capital_inr),
        buy_price_inr=_q2(buy_price_inr),
        sell_price_inr=_q2(sell_price_inr),
        buy_platform_fee_inr=_q2(buy_fee_inr),
        payment_charge_inr=_q2(payment_charge_inr),
        withdrawal_fee_usdt=_q5(withdrawal_fee_usdt),
        deposit_fee_usdt=_q5(deposit_fee_usdt),
        sell_platform_fee_inr=_q2(sell_fee_inr),
        other_charges_inr=_q2(other_charges_inr),
        network=network,
        estimated_transfer_minutes=estimated_transfer_minutes,
        fee_source=fee_source,
        gross_usdt_purchased=_q5(usdt_purchased),
        total_inr_spent=_q2(total_inr_spent),
        effective_buy_price=_q2(effective_buy_price),
        net_usdt_received=_q5(net_usdt_received),
        gross_sale_proceeds_inr=_q2(gross_sale_proceeds),
        total_transaction_charges_inr=_q2(total_charges_inr),
        immediate_bank_receipt_inr=_q2(immediate_bank_receipt),
        gross_spread_per_usdt=_q2(gross_spread),
        gross_spread_pct=_q2(gross_spread_pct),
        gross_trading_profit_inr=_q2(gross_trading_profit),
        economic_profit_before_tax_inr=_q2(economic_profit),
        taxable_gain_inr=tax_res.taxable_gain,
        estimated_income_tax_inr=tax_res.base_income_tax,
        estimated_surcharge_inr=tax_res.surcharge,
        estimated_cess_inr=tax_res.cess,
        estimated_final_tax_inr=tax_res.final_tax_liability,
        tds_withheld_inr=tax_res.tds_withheld,
        capital_blocked_in_tds_inr=tax_res.tds_withheld,
        after_tax_profit_inr=_q2(after_tax_profit),
        net_roi_pct=_q2(net_roi_pct),
        break_even_sell_price=_q2(break_even_sell),
        max_affordable_buy_price=_q2(max_buy),
        max_acceptable_withdrawal_fee_usdt=_q5(max_wd_fee),
    )


def validate_order_for_capital(
    capital_inr: Decimal,
    price: Decimal,
    available_qty: Decimal,
    min_order_fiat: Decimal,
    max_order_fiat: Decimal,
) -> tuple[bool, str]:
    """Check whether a P2P advertisement can satisfy the requested INR capital."""
    if price <= Decimal("0"):
        return False, "Invalid price"
    if min_order_fiat > Decimal("0") and capital_inr < min_order_fiat:
        return False, f"Capital ₹{capital_inr} below minimum order ₹{min_order_fiat}"
    if max_order_fiat > Decimal("0") and capital_inr > max_order_fiat:
        return False, f"Capital ₹{capital_inr} exceeds maximum order ₹{max_order_fiat}"
    needed_usdt = capital_inr / price
    if available_qty > Decimal("0") and needed_usdt > available_qty:
        return False, f"Insufficient liquidity ({_q2(available_qty)} USDT < {_q2(needed_usdt)} USDT needed)"
    return True, "OK"


def validate_buy_quantity_min_order(
    qty_usdt: Decimal,
    price_inr: Decimal,
    min_order_fiat: Decimal,
) -> tuple[bool, Decimal, str]:
    """Validate fixed-quantity buy against fiat minimum order (Test case 1)."""
    cost = _q2(qty_usdt * price_inr)
    if cost < min_order_fiat:
        return False, cost, f"Purchase cost ₹{cost} is below minimum order ₹{min_order_fiat}"
    return True, cost, "OK"


def scan_arbitrage_opportunities(
    buy_ads: List[dict],
    sell_ads: List[dict],
    network_rows: List[dict],
    capital_inr: Decimal = Decimal("100000"),
    min_profit_inr: Decimal = Decimal("0"),
    max_quote_age_seconds: int = 120,
    min_completion_rate: float = 0.0,
    min_completed_orders: int = 0,
    verified_only: bool = False,
    allow_same_exchange: bool = True,
    payment_method: Optional[str] = None,
    executable_only: bool = False,
    no_conditions_only: bool = False,
    max_btc: Optional[float] = None,
    tax_config: TaxConfig | None = None,
    max_results: int = 60,
    now: datetime | None = None,
) -> List[dict]:
    """Compare valid buying ads against valid selling ads across all exchanges."""
    ref_now = now or datetime.now(timezone.utc)
    results: List[dict] = []

    filtered_buys = [
        a for a in buy_ads
        if ad_matches_payment(a.get("payment_methods", []), payment_method)
        and ad_matches_conditions(a.get("restrictions"), no_conditions_only=no_conditions_only, max_btc=max_btc)
    ]
    filtered_sells = [
        a for a in sell_ads
        if ad_matches_payment(a.get("payment_methods", []), payment_method)
        and ad_matches_conditions(a.get("restrictions"), no_conditions_only=no_conditions_only, max_btc=max_btc)
    ]

    # Pre-sort to keep scanning fast even with large order books
    sorted_buys = sorted(filtered_buys, key=lambda a: Decimal(str(a["price"])))[:35]
    sorted_sells = sorted(filtered_sells, key=lambda a: Decimal(str(a["price"])), reverse=True)[:35]

    for b in sorted_buys:
        b_price = Decimal(str(b["price"]))
        if b_price <= Decimal("0"):
            continue
        if verified_only and not b.get("is_verified_merchant"):
            continue
        if float(b.get("completion_rate", 0)) < min_completion_rate:
            continue
        if int(b.get("completed_orders", 0)) < min_completed_orders:
            continue

        b_fetched = b.get("fetched_at")
        if isinstance(b_fetched, str):
            b_fetched = datetime.fromisoformat(b_fetched.replace("Z", "+00:00"))
        if b_fetched and b_fetched.tzinfo is None:
            b_fetched = b_fetched.replace(tzinfo=timezone.utc)
        b_age = int((ref_now - b_fetched).total_seconds()) if b_fetched else 9999

        b_ok, b_reason = validate_order_for_capital(
            capital_inr,
            b_price,
            Decimal(str(b.get("available_qty", "0"))),
            Decimal(str(b.get("min_order_fiat", "0"))),
            Decimal(str(b.get("max_order_fiat", "0"))),
        )

        for s in sorted_sells:
            if not allow_same_exchange and b["exchange_code"] == s["exchange_code"]:
                continue
            s_price = Decimal(str(s["price"]))
            if s_price <= Decimal("0"):
                continue
            if verified_only and not s.get("is_verified_merchant"):
                continue
            if float(s.get("completion_rate", 0)) < min_completion_rate:
                continue
            if int(s.get("completed_orders", 0)) < min_completed_orders:
                continue

            s_fetched = s.get("fetched_at")
            if isinstance(s_fetched, str):
                s_fetched = datetime.fromisoformat(s_fetched.replace("Z", "+00:00"))
            if s_fetched and s_fetched.tzinfo is None:
                s_fetched = s_fetched.replace(tzinfo=timezone.utc)
            s_age = int((ref_now - s_fetched).total_seconds()) if s_fetched else 9999
            data_age = max(b_age, s_age)

            # Quick skip for clearly negative raw spread before heavy math
            if s_price < b_price - Decimal("1"):
                continue

            est_qty = capital_inr / b_price
            best_net: Optional[NetworkOption] = pick_best_network(
                b["exchange_code"], s["exchange_code"], network_rows, b_price, est_qty
            )

            s_ok, s_reason = validate_order_for_capital(
                est_qty * s_price,
                s_price,
                Decimal(str(s.get("available_qty", "0"))),
                Decimal(str(s.get("min_order_fiat", "0"))),
                Decimal(str(s.get("max_order_fiat", "0"))),
            )

            wd_fee = best_net.withdrawal_fee_usdt if best_net else Decimal("0")
            dep_fee = best_net.deposit_fee_usdt if best_net else Decimal("0")
            net_name = best_net.network if best_net else "INCOMPATIBLE"
            net_mins = best_net.estimated_minutes if best_net else 999
            fee_src = best_net.source if best_net else "unavailable"

            prof = calculate_profitability(
                capital_inr=capital_inr,
                buy_price_inr=b_price,
                sell_price_inr=s_price,
                withdrawal_fee_usdt=wd_fee,
                deposit_fee_usdt=dep_fee,
                network=net_name,
                estimated_transfer_minutes=net_mins,
                fee_source=fee_src,
                tax_config=tax_config,
            )

            reasons: List[str] = []
            if data_age > max_quote_age_seconds:
                classification = "stale"
                reasons.append(f"Quote age {data_age}s exceeds limit {max_quote_age_seconds}s")
            elif not best_net:
                classification = "ineligible"
                reasons.append("No compatible blockchain network between exchanges")
            elif not b_ok:
                classification = "ineligible"
                reasons.append(f"Buy ad: {b_reason}")
            elif not s_ok:
                classification = "ineligible"
                reasons.append(f"Sell ad: {s_reason}")
            elif prof.economic_profit_before_tax_inr <= Decimal("0"):
                classification = "unprofitable"
                reasons.append("Transaction fees exceed price spread")
            elif prof.after_tax_profit_inr < min_profit_inr:
                classification = "advertised_spread_only"
                reasons.append(f"After-tax profit ₹{prof.after_tax_profit_inr} below threshold ₹{min_profit_inr}")
            elif b.get("data_source") == "manual" or s.get("data_source") == "manual":
                classification = "requires_manual_verification"
                reasons.append("Includes manually entered quote")
            else:
                classification = "potentially_executable"

            # Composite score (0 - 100)
            avg_comp = (float(b.get("completion_rate", 0)) + float(s.get("completion_rate", 0))) / 2.0
            fresh_bonus = max(0.0, 20.0 - (data_age / max(max_quote_age_seconds, 1)) * 20.0)
            profit_score = float(min(max(prof.net_roi_pct, Decimal("-5")), Decimal("10"))) * 5.0 + 25.0
            reliability_score = avg_comp * 0.25
            speed_bonus = max(0.0, 10.0 - net_mins * 0.5)
            penalty = 0.0 if classification == "potentially_executable" else 40.0
            score = round(max(0.0, min(100.0, profit_score + reliability_score + fresh_bonus + speed_bonus - penalty)), 2)

            strategy = "same_exchange_p2p" if b["exchange_code"] == s["exchange_code"] else "p2p_to_p2p"
            results.append(
                {
                    "route_key": f"{b['exchange_code']}->{s['exchange_code']}",
                    "strategy": strategy,
                    "buy_exchange": b["exchange_code"],
                    "sell_exchange": s["exchange_code"],
                    "buy_adv_id": b.get("adv_id", ""),
                    "sell_adv_id": s.get("adv_id", ""),
                    "buy_merchant": b.get("merchant_name", ""),
                    "sell_merchant": s.get("merchant_name", ""),
                    "buy_merchant_verified": bool(b.get("is_verified_merchant")),
                    "sell_merchant_verified": bool(s.get("is_verified_merchant")),
                    "buy_completion_rate": float(b.get("completion_rate", 0)),
                    "sell_completion_rate": float(s.get("completion_rate", 0)),
                    "buy_payment_methods": b.get("payment_methods", []),
                    "sell_payment_methods": s.get("payment_methods", []),
                    "buy_restrictions": parse_restrictions(b.get("restrictions")),
                    "sell_restrictions": parse_restrictions(s.get("restrictions")),
                    "buy_adv_url": b.get("adv_url", ""),
                    "sell_adv_url": s.get("adv_url", ""),
                    "buy_min_fiat": str(b.get("min_order_fiat", "0")),
                    "buy_max_fiat": str(b.get("max_order_fiat", "0")),
                    "sell_min_fiat": str(s.get("min_order_fiat", "0")),
                    "sell_max_fiat": str(s.get("max_order_fiat", "0")),
                    "buy_price": str(prof.buy_price_inr),
                    "sell_price": str(prof.sell_price_inr),
                    "deployable_capital_inr": str(prof.capital_inr),
                    "usdt_purchased": str(prof.gross_usdt_purchased),
                    "net_usdt_received": str(prof.net_usdt_received),
                    "network": prof.network,
                    "withdrawal_fee_usdt": str(prof.withdrawal_fee_usdt),
                    "estimated_transfer_minutes": prof.estimated_transfer_minutes,
                    "fee_source": prof.fee_source,
                    "gross_spread_inr": str(prof.gross_spread_per_usdt),
                    "gross_spread_pct": str(prof.gross_spread_pct),
                    "gross_sale_proceeds_inr": str(prof.gross_sale_proceeds_inr),
                    "total_charges_inr": str(prof.total_transaction_charges_inr),
                    "economic_profit_inr": str(prof.economic_profit_before_tax_inr),
                    "taxable_gain_inr": str(prof.taxable_gain_inr),
                    "estimated_tax_inr": str(prof.estimated_final_tax_inr),
                    "tds_withheld_inr": str(prof.tds_withheld_inr),
                    "immediate_bank_receipt_inr": str(prof.immediate_bank_receipt_inr),
                    "after_tax_profit_inr": str(prof.after_tax_profit_inr),
                    "net_roi_pct": str(prof.net_roi_pct),
                    "break_even_sell_price": str(prof.break_even_sell_price),
                    "classification": classification,
                    "reasons": reasons,
                    "score": score,
                    "data_age_seconds": data_age,
                }
            )

    # Rank actionable first, then by score descending
    priority = {
        "potentially_executable": 0,
        "requires_manual_verification": 1,
        "advertised_spread_only": 2,
        "unprofitable": 3,
        "ineligible": 4,
        "stale": 5,
    }
    if executable_only:
        results = [r for r in results if r["classification"] == "potentially_executable"]
    results.sort(key=lambda r: (priority.get(r["classification"], 9), -r["score"], -Decimal(r["after_tax_profit_inr"])))
    return results[:max_results]
