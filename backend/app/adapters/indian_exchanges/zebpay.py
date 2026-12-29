"""ZebPay public spot market adapter.

Official public REST endpoint: GET https://sapi.zebpay.com/api/v2/market/allTickers
No API key required.
"""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import List

import httpx
from app.adapters.base import BaseExchangeAdapter, NormalizedP2PAd, NormalizedSpotTicker

ZEBPAY_TICKERS_URL = "https://sapi.zebpay.com/api/v2/market/allTickers"
TARGET_SYMBOLS = {
    "USDT-INR",
    "USDC-INR",
    "BTC-INR",
    "ETH-INR",
    "SOL-INR",
    "BTC-USDT",
    "ETH-USDT",
    "SOL-USDT",
}


def _dec(val, default: str = "0") -> Decimal:
    if val in (None, ""):
        return Decimal(default)
    try:
        return Decimal(str(val))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal(default)


class ZebPayAdapter(BaseExchangeAdapter):
    code = "zebpay"

    def __init__(self, client: httpx.AsyncClient | None = None):
        self._external_client = client

    async def fetch_p2p_ads(
        self,
        asset: str = "USDT",
        fiat: str = "INR",
        rows: int = 20,
    ) -> List[NormalizedP2PAd]:
        # ZebPay is a spot exchange, not a P2P marketplace
        return []

    async def fetch_spot_tickers(self) -> List[NormalizedSpotTicker]:
        async def _get(client: httpx.AsyncClient) -> List[NormalizedSpotTicker]:
            resp = await client.get(
                ZEBPAY_TICKERS_URL,
                headers={"Accept": "application/json", "User-Agent": "Mozilla/5.0 ElvarisTerminal/1.0"},
            )
            resp.raise_for_status()
            payload = resp.json()
            rows = payload.get("data") or []
            now = datetime.now(timezone.utc)
            out: List[NormalizedSpotTicker] = []
            for row in rows:
                raw_sym = str(row.get("symbol", "")).upper()
                if raw_sym not in TARGET_SYMBOLS:
                    continue
                norm_sym = raw_sym.replace("-", "")
                out.append(
                    NormalizedSpotTicker(
                        exchange_code=self.code,
                        symbol=norm_sym,
                        bid=_dec(row.get("bid")),
                        ask=_dec(row.get("ask")),
                        last_price=_dec(row.get("last") or row.get("close")),
                        high_24h=_dec(row.get("high")),
                        low_24h=_dec(row.get("low")),
                        volume_24h=_dec(row.get("baseVolume")),
                        change_24h_pct=_dec(row.get("percentage")),
                        data_source="live",
                        fetched_at=now,
                    )
                )
            return out

        if self._external_client:
            return await _get(self._external_client)
        async with httpx.AsyncClient(timeout=15.0) as client:
            return await _get(client)
