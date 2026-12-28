"""Common normalized structures and base interface for all exchange adapters."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from decimal import Decimal
from typing import List, Optional


@dataclass
class NormalizedP2PAd:
    exchange_code: str
    adv_id: str
    merchant_id: str
    merchant_name: str
    asset: str
    fiat: str
    direction: str  # USER perspective: "BUY" (user buys USDT) or "SELL" (user sells USDT)
    price: Decimal
    available_qty: Decimal
    min_order_fiat: Decimal
    max_order_fiat: Decimal
    payment_methods: List[str] = field(default_factory=list)
    is_verified_merchant: bool = False
    completed_orders: int = 0
    completion_rate: float = 0.0
    positive_feedback: float = 0.0
    avg_release_minutes: Optional[float] = None
    avg_pay_minutes: Optional[float] = None
    terms: str = ""
    adv_url: str = ""
    data_source: str = "live"
    source_timestamp: Optional[datetime] = None
    fetched_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    restrictions: str = ""


@dataclass
class NormalizedSpotTicker:
    exchange_code: str
    symbol: str
    bid: Decimal
    ask: Decimal
    last_price: Decimal
    high_24h: Decimal
    low_24h: Decimal
    volume_24h: Decimal
    change_24h_pct: Decimal
    data_source: str = "live"
    fetched_at: datetime = field(default_factory=lambda: datetime.now(timezone.utc))


class BaseExchangeAdapter(ABC):
    code: str

    @abstractmethod
    async def fetch_p2p_ads(
        self,
        asset: str = "USDT",
        fiat: str = "INR",
        rows: int = 20,
    ) -> List[NormalizedP2PAd]:
        ...

    async def fetch_spot_tickers(self) -> List[NormalizedSpotTicker]:
        return []
