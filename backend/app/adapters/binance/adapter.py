"""Binance P2P read-only public adapter.

Uses Binance's public frontend-facing C2C search endpoint:
POST https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search

Note on direction normalization:
- Requesting tradeType='BUY' on Binance returns ads where the USER can BUY USDT from the merchant.
- Requesting tradeType='SELL' on Binance returns ads where the USER can SELL USDT to the merchant.
"""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import List

import httpx
from app.adapters.base import BaseExchangeAdapter, NormalizedP2PAd

logger = logging.getLogger(__name__)

BINANCE_P2P_URL = "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search"


def _dec(val, default: str = "0") -> Decimal:
    try:
        return Decimal(str(val))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal(default)


class BinanceP2PAdapter(BaseExchangeAdapter):
    code = "binance"

    def __init__(self, client: httpx.AsyncClient | None = None):
        self._external_client = client

    async def _query_side(
        self,
        client: httpx.AsyncClient,
        asset: str,
        fiat: str,
        user_direction: str,
        rows: int,
    ) -> List[NormalizedP2PAd]:
        payload = {
            "asset": asset,
            "fiat": fiat,
            "tradeType": user_direction,  # BUY = user buys USDT; SELL = user sells USDT
            "page": 1,
            "rows": min(max(rows, 5), 20),
            "payTypes": [],
            "publisherType": None,
            "transAmount": "",
        }
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ElvarisTerminal/1.0",
            "Accept": "application/json",
        }
        resp = await client.post(BINANCE_P2P_URL, json=payload, headers=headers)
        resp.raise_for_status()
        body = resp.json()
        items = body.get("data") or []
        now = datetime.now(timezone.utc)
        ads: List[NormalizedP2PAd] = []

        for entry in items:
            adv = entry.get("adv") or {}
            advertiser = entry.get("advertiser") or {}
            adv_no = str(adv.get("advNo", ""))
            if not adv_no:
                continue

            methods = []
            for m in adv.get("tradeMethods") or []:
                name = m.get("tradeMethodShortName") or m.get("tradeMethodName") or m.get("identifier")
                if name:
                    methods.append(str(name).strip())

            comp_rate_raw = advertiser.get("monthFinishRate")
            try:
                comp_rate = round(float(comp_rate_raw) * 100.0, 2) if comp_rate_raw is not None else 0.0
            except (TypeError, ValueError):
                comp_rate = 0.0

            pos_rate_raw = advertiser.get("positiveRate")
            try:
                pos_rate = round(float(pos_rate_raw) * 100.0, 2) if pos_rate_raw is not None else 0.0
            except (TypeError, ValueError):
                pos_rate = 0.0

            is_verified = (
                str(advertiser.get("userType", "")).lower() == "merchant"
                or str(adv.get("classify", "")).lower() == "profession"
            )

            pay_time_min = adv.get("payTimeLimit")
            try:
                pay_time = float(pay_time_min) if pay_time_min is not None else None
            except (TypeError, ValueError):
                pay_time = None

            side_slug = "buy" if user_direction == "BUY" else "sell"
            ads.append(
                NormalizedP2PAd(
                    exchange_code=self.code,
                    adv_id=adv_no,
                    merchant_id=str(advertiser.get("userNo", "")),
                    merchant_name=str(advertiser.get("nickName", "Unknown")),
                    asset=asset,
                    fiat=fiat,
                    direction=user_direction,
                    price=_dec(adv.get("price")),
                    available_qty=_dec(adv.get("tradableQuantity") or adv.get("surplusAmount")),
                    min_order_fiat=_dec(adv.get("minSingleTransAmount")),
                    max_order_fiat=_dec(adv.get("dynamicMaxSingleTransAmount") or adv.get("maxSingleTransAmount")),
                    payment_methods=list(dict.fromkeys(methods)),
                    is_verified_merchant=is_verified,
                    completed_orders=int(advertiser.get("monthOrderCount") or 0),
                    completion_rate=comp_rate,
                    positive_feedback=pos_rate,
                    avg_release_minutes=None,
                    avg_pay_minutes=pay_time,
                    terms=str(adv.get("remarks") or "")[:500],
                    adv_url=f"https://p2p.binance.com/en/trade/{side_slug}/{asset}?fiat={fiat}&payment=all-payments",
                    data_source="live",
                    source_timestamp=now,
                    fetched_at=now,
                    restrictions="",
                )
            )
        return ads

    async def fetch_p2p_ads(
        self,
        asset: str = "USDT",
        fiat: str = "INR",
        rows: int = 20,
    ) -> List[NormalizedP2PAd]:
        if self._external_client:
            buys = await self._query_side(self._external_client, asset, fiat, "BUY", rows)
            sells = await self._query_side(self._external_client, asset, fiat, "SELL", rows)
            return buys + sells

        async with httpx.AsyncClient(timeout=15.0) as client:
            buys = await self._query_side(client, asset, fiat, "BUY", rows)
            sells = await self._query_side(client, asset, fiat, "SELL", rows)
            return buys + sells
