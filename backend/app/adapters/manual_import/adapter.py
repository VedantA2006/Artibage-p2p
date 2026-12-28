"""Manual quote import helper for platforms without accessible public P2P APIs."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import List

from app.adapters.base import NormalizedP2PAd


def build_manual_ad(
    exchange_code: str,
    direction: str,
    price: Decimal,
    available_qty: Decimal,
    min_order_fiat: Decimal,
    max_order_fiat: Decimal,
    merchant_name: str = "Manual Quote",
    payment_methods: List[str] | None = None,
    asset: str = "USDT",
    fiat: str = "INR",
    adv_url: str = "",
    terms: str = "",
) -> NormalizedP2PAd:
    now = datetime.now(timezone.utc)
    return NormalizedP2PAd(
        exchange_code=exchange_code,
        adv_id=f"manual-{uuid.uuid4().hex[:12]}",
        merchant_id="manual",
        merchant_name=merchant_name or "Manual Quote",
        asset=asset.upper(),
        fiat=fiat.upper(),
        direction=direction.upper(),
        price=price,
        available_qty=available_qty,
        min_order_fiat=min_order_fiat,
        max_order_fiat=max_order_fiat,
        payment_methods=payment_methods or ["IMPS"],
        is_verified_merchant=False,
        completed_orders=0,
        completion_rate=0.0,
        positive_feedback=0.0,
        terms=terms,
        adv_url=adv_url,
        data_source="manual",
        source_timestamp=now,
        fetched_at=now,
        restrictions="Manually entered quote — verify live before executing",
    )
