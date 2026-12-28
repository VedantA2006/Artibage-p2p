"""Realistic backtesting helpers preventing look-ahead bias and duplicate liquidity reuse."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Dict, List

from app.arbitrage.engine import calculate_profitability
from app.tax.engine import TaxConfig


@dataclass
class DelayedTradeResult:
    buy_price: Decimal
    initial_sell_price: Decimal
    settled_sell_price: Decimal
    economic_profit_inr: Decimal
    after_tax_profit_inr: Decimal
    survived_delay: bool


def evaluate_delayed_execution(
    capital_inr: Decimal,
    buy_price: Decimal,
    initial_sell_price: Decimal,
    settled_sell_price: Decimal,
    withdrawal_fee_usdt: Decimal = Decimal("0"),
    transfer_minutes: int = 5,
    tax_config: TaxConfig | None = None,
) -> DelayedTradeResult:
    """Evaluate arbitrage outcome using the selling quote available AFTER transfer delay."""
    prof = calculate_profitability(
        capital_inr=capital_inr,
        buy_price_inr=buy_price,
        sell_price_inr=settled_sell_price,
        withdrawal_fee_usdt=withdrawal_fee_usdt,
        estimated_transfer_minutes=transfer_minutes,
        tax_config=tax_config,
    )
    return DelayedTradeResult(
        buy_price=buy_price,
        initial_sell_price=initial_sell_price,
        settled_sell_price=settled_sell_price,
        economic_profit_inr=prof.economic_profit_before_tax_inr,
        after_tax_profit_inr=prof.after_tax_profit_inr,
        survived_delay=prof.economic_profit_before_tax_inr > Decimal("0"),
    )


def allocate_non_overlapping_liquidity(
    requests: List[dict],
    available_by_adv: Dict[str, Decimal],
) -> List[dict]:
    """Allocate limited advertisement liquidity across overlapping simulated trades without double-counting."""
    remaining = {k: Decimal(str(v)) for k, v in available_by_adv.items()}
    outcomes: List[dict] = []
    for req in requests:
        adv_id = req["adv_id"]
        wanted = Decimal(str(req["qty_usdt"]))
        avail = remaining.get(adv_id, Decimal("0"))
        if avail >= wanted and wanted > Decimal("0"):
            remaining[adv_id] = avail - wanted
            outcomes.append({**req, "allocated_qty": str(wanted), "status": "filled"})
        elif avail > Decimal("0"):
            remaining[adv_id] = Decimal("0")
            outcomes.append({**req, "allocated_qty": str(avail), "status": "partial"})
        else:
            outcomes.append({**req, "allocated_qty": "0", "status": "rejected_no_liquidity"})
    return outcomes
