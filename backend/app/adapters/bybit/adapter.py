"""Bybit P2P read-only public adapter.

Uses Bybit's frontend-facing OTC item list endpoint:
POST https://api2.bybit.com/fiat/otc/item/online

Note on direction normalization (verified against Bybit OTC response):
- side='1' returns merchant SELL ads -> USER direction is 'BUY' (user buys USDT).
- side='0' returns merchant BUY ads  -> USER direction is 'SELL' (user sells USDT).
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import List

import httpx
from app.adapters.base import BaseExchangeAdapter, NormalizedP2PAd

BYBIT_P2P_URL = "https://api2.bybit.com/fiat/otc/item/online"

# Verified official Bybit INR payment method ID -> human-readable name mapping
# (Fetched from https://api2.bybit.com/fiat/otc/configuration/queryAllPaymentList)
BYBIT_PAYMENT_MAP = {
    "14": "Bank Transfer",
    "18": "Cash Deposit to Bank",
    "29": "Google Pay",
    "32": "IMPS",
    "40": "Bank Transfer (India)",
    "42": "MobiKwik",
    "55": "Paytm",
    "57": "PhonePe",
    "82": "UPI",
    "220": "Bank Transfer (India)",
    "569": "State Bank",
    "580": "NEFT",
    "615": "Digital eRupee",
    "645": "Digital eRupee",
}


def _dec(val, default: str = "0") -> Decimal:
    try:
        return Decimal(str(val))
    except (InvalidOperation, TypeError, ValueError):
        return Decimal(default)


def _build_bybit_restrictions(item: dict) -> str:
    prefs = item.get("tradingPreferenceSet") or {}
    min_reg_days = int(prefs.get("registerTimeThreshold") or 0) if prefs.get("hasRegisterTime") else 0
    min_orders = int(prefs.get("orderFinishNumberDay30") or 0) if prefs.get("hasOrderFinishNumberDay30") else 0
    min_rate = float(prefs.get("completeRateDay30") or 0.0) if prefs.get("hasCompleteRateDay30") else 0.0
    unpost_ad = bool(prefs.get("hasUnPostAd"))
    auth_maker = bool(item.get("authMaker"))
    extra_verif = bool(item.get("verificationOrderSwitch"))

    summary: List[str] = []
    if min_reg_days > 0:
        summary.append(f"Reg ≥ {min_reg_days}d")
    if min_orders > 0:
        summary.append(f"30d Orders ≥ {min_orders}")
    if min_rate > 0:
        summary.append(f"30d Rate ≥ {min_rate:g}%")
    if unpost_ad:
        summary.append("No Active Ad")
    if auth_maker:
        summary.append("Verified Maker Only")

    has_conditions = bool(
        min_reg_days > 0 or min_orders > 0 or min_rate > 0 or unpost_ad or auth_maker or extra_verif
    )
    return json.dumps(
        {
            "has_conditions": has_conditions,
            "min_btc": 0.0,
            "min_reg_days": min_reg_days,
            "min_orders_30d": min_orders,
            "min_completion_30d": min_rate,
            "min_volume": 0.0,
            "extra_kyc": extra_verif,
            "auth_maker": auth_maker,
            "summary": summary,
        }
    )


class BybitP2PAdapter(BaseExchangeAdapter):
    code = "bybit"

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
        # Bybit side: "1" = user BUYS crypto, "0" = user SELLS crypto
        bybit_side = "1" if user_direction == "BUY" else "0"
        payload = {
            "userId": "",
            "tokenId": asset,
            "currencyId": fiat,
            "payment": [],
            "side": bybit_side,
            "size": str(min(max(rows, 5), 20)),
            "page": "1",
            "amount": "",
            "authMaker": False,
            "canTrade": False,
        }
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ElvarisTerminal/1.0",
            "Accept": "application/json",
        }
        resp = await client.post(BYBIT_P2P_URL, json=payload, headers=headers)
        resp.raise_for_status()
        body = resp.json()
        items = (body.get("result") or {}).get("items") or []
        now = datetime.now(timezone.utc)
        ads: List[NormalizedP2PAd] = []

        for item in items:
            adv_id = str(item.get("id", ""))
            if not adv_id:
                continue

            # Skip ads whose country restriction explicitly excludes India (IND)
            prefs = item.get("tradingPreferenceSet") or {}
            if fiat.upper() == "INR" and prefs.get("hasNationalLimit"):
                raw_limit = str(prefs.get("nationalLimit") or "").upper()
                allowed_countries = {c.strip() for c in raw_limit.split(",") if c.strip()}
                if allowed_countries and "IND" not in allowed_countries:
                    continue

            raw_payments = item.get("payments") or []
            methods = [BYBIT_PAYMENT_MAP.get(str(p), f"Method {p}") for p in raw_payments]

            comp_rate = 0.0
            try:
                comp_rate = round(float(item.get("recentExecuteRate") or 0.0), 2)
            except (TypeError, ValueError):
                comp_rate = 0.0

            is_verified = bool(item.get("authTag")) or "VA" in (item.get("authTag") or [])
            pay_period = item.get("paymentPeriod")
            try:
                pay_mins = float(pay_period) if pay_period is not None else None
            except (TypeError, ValueError):
                pay_mins = None

            action_type = "1" if user_direction == "BUY" else "0"
            side_slug = "buy" if user_direction == "BUY" else "sell"
            user_mask_id = str(item.get("userMaskId") or item.get("userId") or "").strip()
            if user_mask_id == "0":
                user_mask_id = ""
            direct_url = (
                f"https://www.bybit.com/en/p2p/profile/{user_mask_id}/{asset}/{fiat}/item"
                if user_mask_id
                else f"https://www.bybit.com/en/p2p/{side_slug}/{asset}/{fiat}?actionType={action_type}&token={asset}&fiat={fiat}"
            )
            ads.append(
                NormalizedP2PAd(
                    exchange_code=self.code,
                    adv_id=adv_id,
                    merchant_id=user_mask_id,
                    merchant_name=str(item.get("nickName", "Unknown")),
                    asset=asset,
                    fiat=fiat,
                    direction=user_direction,
                    price=_dec(item.get("price")),
                    available_qty=_dec(item.get("lastQuantity") or item.get("quantity")),
                    min_order_fiat=_dec(item.get("minAmount")),
                    max_order_fiat=_dec(item.get("maxAmount")),
                    payment_methods=list(dict.fromkeys(methods)),
                    is_verified_merchant=is_verified,
                    completed_orders=int(item.get("recentOrderNum") or 0),
                    completion_rate=comp_rate,
                    positive_feedback=0.0,
                    avg_release_minutes=None,
                    avg_pay_minutes=pay_mins,
                    terms=str(item.get("remark") or "")[:500],
                    adv_url=direct_url,
                    data_source="live",
                    source_timestamp=now,
                    fetched_at=now,
                    restrictions=_build_bybit_restrictions(item),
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
