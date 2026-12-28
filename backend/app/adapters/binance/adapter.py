"""Binance P2P read-only public adapter.

Uses Binance's public frontend-facing C2C search endpoint:
POST https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search

And enriches each advertiser's ads via Binance's public profile endpoint:
GET https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/user/profile-and-ads-list?userNo=<userNo>
which exposes counterparty restrictions stripped from adv/search (such as
buyerBtcPositionLimit, buyerRegDaysLimit, and trade count/volume limits).
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List

import httpx
from app.adapters.base import BaseExchangeAdapter, NormalizedP2PAd

logger = logging.getLogger(__name__)

BINANCE_P2P_URL = "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/adv/search"
BINANCE_PROFILE_ADS_URL = "https://p2p.binance.com/bapi/c2c/v2/friendly/c2c/user/profile-and-ads-list"


def _dec(val, default: str = "0") -> Decimal:
    try:
        return Decimal(str(val))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal(default)


def _float(val, default: float = 0.0) -> float:
    try:
        return float(val) if val is not None else default
    except (TypeError, ValueError):
        return default


def _int(val, default: int = 0) -> int:
    try:
        return int(val) if val is not None else default
    except (TypeError, ValueError):
        return default


def _build_restrictions(adv: Dict[str, Any]) -> str:
    """Build structured JSON string describing counterparty requirements on a Binance ad."""
    min_btc = _float(adv.get("buyerBtcPositionLimit"), 0.0)
    min_reg_days = _int(adv.get("buyerRegDaysLimit"), 0)
    min_orders = max(
        _int(adv.get("userAllTradeCountMin"), 0),
        _int(adv.get("userTradeCompleteCountMin"), 0),
        _int(adv.get("userBuyTradeCountMin"), 0),
        _int(adv.get("userSellTradeCountMin"), 0),
    )
    min_rate = _float(adv.get("userTradeCompleteRateMin"), 0.0)
    min_vol = _float(adv.get("userTradeVolumeMin"), 0.0)
    extra_kyc = bool(adv.get("takerAdditionalKycRequired"))

    summary: List[str] = []
    if min_btc > 0:
        btc_str = f"{min_btc:g}"
        summary.append(f"Min {btc_str} BTC")
    if min_reg_days > 0:
        summary.append(f"Reg ≥ {min_reg_days}d")
    if min_orders > 0:
        summary.append(f"Orders ≥ {min_orders}")
    if min_rate > 0:
        summary.append(f"Rate ≥ {min_rate:g}%")
    if min_vol > 0:
        summary.append(f"Vol ≥ {min_vol:g}")

    has_conditions = bool(
        min_btc > 0 or min_reg_days > 0 or min_orders > 0 or min_rate > 0 or min_vol > 0
    )

    return json.dumps(
        {
            "has_conditions": has_conditions,
            "min_btc": min_btc,
            "min_reg_days": min_reg_days,
            "min_orders_30d": min_orders,
            "min_completion_30d": min_rate,
            "min_volume": min_vol,
            "extra_kyc": extra_kyc,
            "auth_maker": False,
            "summary": summary,
        }
    )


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
    ) -> List[dict]:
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
        return body.get("data") or []

    async def _fetch_profile_adv_details(
        self,
        client: httpx.AsyncClient,
        user_nos: List[str],
    ) -> Dict[str, Dict[str, Any]]:
        """Fetch full ad details (including buyerBtcPositionLimit) keyed by advNo."""
        details_by_adv: Dict[str, Dict[str, Any]] = {}
        if not user_nos:
            return details_by_adv

        sem = asyncio.Semaphore(12)
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ElvarisTerminal/1.0",
            "Accept": "application/json",
        }

        async def _one(user_no: str) -> None:
            async with sem:
                try:
                    resp = await client.get(
                        BINANCE_PROFILE_ADS_URL,
                        params={"userNo": user_no},
                        headers=headers,
                        timeout=8.0,
                    )
                    if resp.status_code != 200:
                        return
                    data = (resp.json() or {}).get("data") or {}
                    for ad in (data.get("buyList") or []) + (data.get("sellList") or []):
                        adv_no = str(ad.get("advNo") or "")
                        if adv_no:
                            details_by_adv[adv_no] = ad
                except Exception:
                    return

        await asyncio.gather(*[_one(u) for u in user_nos])
        return details_by_adv

    def _normalize_entries(
        self,
        items: List[dict],
        asset: str,
        fiat: str,
        user_direction: str,
        details_by_adv: Dict[str, Dict[str, Any]],
    ) -> List[NormalizedP2PAd]:
        now = datetime.now(timezone.utc)
        ads: List[NormalizedP2PAd] = []

        for entry in items:
            adv = entry.get("adv") or {}
            advertiser = entry.get("advertiser") or {}
            adv_no = str(adv.get("advNo", ""))
            if not adv_no:
                continue

            # Merge hidden restriction fields from profile-and-ads-list when available
            merged_adv = dict(adv)
            if adv_no in details_by_adv:
                for k, v in details_by_adv[adv_no].items():
                    if merged_adv.get(k) is None and v is not None:
                        merged_adv[k] = v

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
            user_no = str(advertiser.get("userNo", "")).strip()
            direct_url = (
                f"https://p2p.binance.com/en/advertiserDetail?advertiserNo={user_no}"
                if user_no
                else f"https://p2p.binance.com/en/trade/{side_slug}/{asset}?fiat={fiat}&payment=all-payments"
            )
            ads.append(
                NormalizedP2PAd(
                    exchange_code=self.code,
                    adv_id=adv_no,
                    merchant_id=user_no,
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
                    adv_url=direct_url,
                    data_source="live",
                    source_timestamp=now,
                    fetched_at=now,
                    restrictions=_build_restrictions(merged_adv),
                )
            )
        return ads

    async def _collect_with_client(
        self,
        client: httpx.AsyncClient,
        asset: str,
        fiat: str,
        rows: int,
    ) -> List[NormalizedP2PAd]:
        buy_items, sell_items = await asyncio.gather(
            self._query_side(client, asset, fiat, "BUY", rows),
            self._query_side(client, asset, fiat, "SELL", rows),
        )
        user_nos = list(
            {
                str(e.get("advertiser", {}).get("userNo") or "").strip()
                for e in buy_items + sell_items
                if e.get("advertiser", {}).get("userNo")
            }
        )
        details_by_adv = await self._fetch_profile_adv_details(client, user_nos)
        return (
            self._normalize_entries(buy_items, asset, fiat, "BUY", details_by_adv)
            + self._normalize_entries(sell_items, asset, fiat, "SELL", details_by_adv)
        )

    async def fetch_p2p_ads(
        self,
        asset: str = "USDT",
        fiat: str = "INR",
        rows: int = 20,
    ) -> List[NormalizedP2PAd]:
        if self._external_client:
            return await self._collect_with_client(self._external_client, asset, fiat, rows)

        async with httpx.AsyncClient(timeout=15.0) as client:
            return await self._collect_with_client(client, asset, fiat, rows)
