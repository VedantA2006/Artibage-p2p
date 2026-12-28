"""Blockchain network compatibility and fee optimizer."""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal
from typing import Dict, List, Optional


@dataclass
class NetworkOption:
    network: str
    withdrawal_fee_usdt: Decimal
    deposit_fee_usdt: Decimal
    total_fee_usdt: Decimal
    min_withdrawal_usdt: Decimal
    min_deposit_usdt: Decimal
    estimated_minutes: int
    required_confirmations: int
    deposit_enabled: bool
    withdrawal_enabled: bool
    source: str
    estimated_cost_inr: Decimal = Decimal("0")


def find_compatible_networks(
    buy_exchange: str,
    sell_exchange: str,
    network_rows: List[dict],
    usdt_price_inr: Decimal = Decimal("100"),
    usdt_qty: Decimal = Decimal("0"),
) -> List[NetworkOption]:
    """Return all mutually supported enabled networks sorted by lowest fee then fastest time.

    Never recommends a network that is missing or disabled on either exchange.
    """
    if buy_exchange == sell_exchange:
        return [
            NetworkOption(
                network="INTERNAL",
                withdrawal_fee_usdt=Decimal("0"),
                deposit_fee_usdt=Decimal("0"),
                total_fee_usdt=Decimal("0"),
                min_withdrawal_usdt=Decimal("0"),
                min_deposit_usdt=Decimal("0"),
                estimated_minutes=0,
                required_confirmations=0,
                deposit_enabled=True,
                withdrawal_enabled=True,
                source="same_exchange",
                estimated_cost_inr=Decimal("0"),
            )
        ]

    buy_map: Dict[str, dict] = {}
    sell_map: Dict[str, dict] = {}
    for row in network_rows:
        if row["exchange_code"] == buy_exchange:
            buy_map[row["network"]] = row
        if row["exchange_code"] == sell_exchange:
            sell_map[row["network"]] = row

    compatible: List[NetworkOption] = []
    for net, b_row in buy_map.items():
        s_row = sell_map.get(net)
        if not s_row:
            continue
        if not b_row.get("withdrawal_enabled", True) or not s_row.get("deposit_enabled", True):
            continue

        wd_fee = Decimal(str(b_row.get("withdrawal_fee", "0")))
        dep_fee = Decimal(str(s_row.get("deposit_fee", "0")))
        min_wd = Decimal(str(b_row.get("min_withdrawal", "0")))
        min_dep = Decimal(str(s_row.get("min_deposit", "0")))

        if usdt_qty > Decimal("0") and (usdt_qty < min_wd or (usdt_qty - wd_fee) < min_dep):
            continue

        total_fee = wd_fee + dep_fee
        est_minutes = int(b_row.get("estimated_minutes", 5))
        confirms = max(
            int(b_row.get("required_confirmations", 1)),
            int(s_row.get("required_confirmations", 1)),
        )
        source = (
            "live_api"
            if b_row.get("source") == "live_api" and s_row.get("source") == "live_api"
            else "manual_estimate"
        )
        compatible.append(
            NetworkOption(
                network=net,
                withdrawal_fee_usdt=wd_fee,
                deposit_fee_usdt=dep_fee,
                total_fee_usdt=total_fee,
                min_withdrawal_usdt=min_wd,
                min_deposit_usdt=min_dep,
                estimated_minutes=est_minutes,
                required_confirmations=confirms,
                deposit_enabled=True,
                withdrawal_enabled=True,
                source=source,
                estimated_cost_inr=(total_fee * usdt_price_inr).quantize(Decimal("0.01")),
            )
        )

    compatible.sort(key=lambda x: (x.total_fee_usdt, x.estimated_minutes))
    return compatible


def pick_best_network(
    buy_exchange: str,
    sell_exchange: str,
    network_rows: List[dict],
    usdt_price_inr: Decimal = Decimal("100"),
    usdt_qty: Decimal = Decimal("0"),
) -> Optional[NetworkOption]:
    options = find_compatible_networks(
        buy_exchange, sell_exchange, network_rows, usdt_price_inr, usdt_qty
    )
    return options[0] if options else None
