"""CoinDCX public spot market adapter.

Official public REST endpoint: GET https://api.coindcx.com/exchange/ticker
No API key required.
"""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import List

import httpx
from app.adapters.base import BaseExchangeAdapter, NormalizedP2PAd, NormalizedSpotTicker

COINDCX_TICKER_URL = "https://api.coindcx.com/exchange/ticker"
TARGET_MARKETS = {"USDTINR", "BTCINR", "ETHINR", "SOLINR", "USDCINR", "BTCUSDT", "ETHUSDT", "SOLUSDT"}


def _dec(val, default: str = "0") -> Decimal:
    try:
        return Decimal(str(val))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal(default)


class CoinDCXAdapter(BaseExchangeAdapter):
    code = "coindcx"

    def __init__(self, client: httpx.AsyncClient | None = None):
        self._external_client = client

    async def fetch_p2p_ads(
        self,
        asset: str = "USDT",
        fiat: str = "INR",
        rows: int = 20,
    ) -> List[NormalizedP2PAd]:
        # CoinDCX is a spot orderbook exchange, not a P2P marketplace
        return []

    async def fetch_spot_tickers(self) -> List[NormalizedSpotTicker]:
        async def _get(client: httpx.AsyncClient) -> List[NormalizedSpotTicker]:
            resp = await client.get(COINDCX_TICKER_URL, headers={"Accept": "application/json"})
            resp.raise_for_status()
            rows = resp.json()
            now = datetime.now(timezone.utc)
            out: List[NormalizedSpotTicker] = []
            for row in rows:
                market = str(row.get("market", ""))
                if market not in TARGET_MARKETS:
                    continue
                out.append(
                    NormalizedSpotTicker(
                        exchange_code=self.code,
                        symbol=market,
                        bid=_dec(row.get("bid")),
                        ask=_dec(row.get("ask")),
                        last_price=_dec(row.get("last_price")),
                        high_24h=_dec(row.get("high")),
                        low_24h=_dec(row.get("low")),
                        volume_24h=_dec(row.get("volume")),
                        change_24h_pct=_dec(row.get("change_24_hour")),
                        data_source="live",
                        fetched_at=now,
                    )
                )
            return out

        if self._external_client:
            return await _get(self._external_client)
        async with httpx.AsyncClient(timeout=15.0) as client:
            return await _get(client)
