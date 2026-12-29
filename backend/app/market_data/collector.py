"""Asynchronous market data collector worker with backoff, normalization, and DB persistence."""
from __future__ import annotations

import asyncio
import json
import logging
import time
from datetime import datetime, timezone
from decimal import Decimal
from typing import Dict, List

from sqlalchemy.orm import Session

from app.adapters.binance.adapter import BinanceP2PAdapter
from app.adapters.bybit.adapter import BybitP2PAdapter
from app.adapters.indian_exchanges.coindcx import CoinDCXAdapter
from app.adapters.indian_exchanges.zebpay import ZebPayAdapter
from app.arbitrage.engine import scan_arbitrage_opportunities
from app.config.registry import DEFAULT_NETWORK_FEES, EXCHANGE_REGISTRY
from app.database.session import SessionLocal
from app.models.entities import (
    ArbitrageOpportunity,
    Exchange,
    MarketQuoteSnapshot,
    MerchantProfile,
    NetworkFee,
    P2PAdvertisement,
    SpotTicker,
    SystemLog,
)
from app.security.crypto import redact_secrets

logger = logging.getLogger(__name__)


def _log(db: Session, level: str, component: str, message: str) -> None:
    try:
        db.add(SystemLog(level=level, component=component, message=redact_secrets(message)[:1000]))
        db.commit()
    except Exception:
        db.rollback()


def seed_registry_and_fees(db: Session) -> None:
    """Seed verified exchange registry and default network fee matrix if missing."""
    for entry in EXCHANGE_REGISTRY:
        existing = db.query(Exchange).filter(Exchange.code == entry["code"]).first()
        if not existing:
            db.add(Exchange(**entry))
    db.commit()

    for ex, net, wd_fee, dep_fee, min_wd, min_dep, est_min, confirms in DEFAULT_NETWORK_FEES:
        existing = (
            db.query(NetworkFee)
            .filter(
                NetworkFee.exchange_code == ex,
                NetworkFee.asset == "USDT",
                NetworkFee.network == net,
            )
            .first()
        )
        if not existing:
            db.add(
                NetworkFee(
                    exchange_code=ex,
                    asset="USDT",
                    network=net,
                    withdrawal_fee=wd_fee,
                    deposit_fee=dep_fee,
                    min_withdrawal=min_wd,
                    min_deposit=min_dep,
                    estimated_minutes=est_min,
                    required_confirmations=confirms,
                    source="manual_estimate",
                )
            )
    db.commit()


class MarketDataCollector:
    """Periodically polls enabled live exchange adapters and updates SQLite."""

    def __init__(self) -> None:
        self.adapters = {
            "binance": BinanceP2PAdapter(),
            "bybit": BybitP2PAdapter(),
            "coindcx": CoinDCXAdapter(),
            "zebpay": ZebPayAdapter(),
        }
        self._running_lock = asyncio.Lock()
        self.last_cycle_at: datetime | None = None
        self.last_cycle_status: str = "idle"
        self.total_cycles: int = 0

    async def collect_once(self) -> Dict[str, dict]:
        if self._running_lock.locked():
            return {"status": "skipped", "reason": "Collection already in progress"}

        async with self._running_lock:
            summary: Dict[str, dict] = {}
            db = SessionLocal()
            try:
                enabled_exchanges = (
                    db.query(Exchange)
                    .filter(Exchange.code.in_(list(self.adapters.keys())), Exchange.enabled == True)  # noqa: E712
                    .all()
                )
                for ex in enabled_exchanges:
                    adapter = self.adapters[ex.code]
                    t0 = time.perf_counter()
                    try:
                        if ex.supports_inr_p2p:
                            ads = await adapter.fetch_p2p_ads(asset="USDT", fiat="INR", rows=20)
                            latency_ms = int((time.perf_counter() - t0) * 1000)
                            self._persist_p2p_ads(db, ex.code, ads)
                            ex.status = "connected"
                            ex.last_success_at = datetime.now(timezone.utc)
                            ex.last_latency_ms = latency_ms
                            ex.ads_collected_last = len(ads)
                            ex.last_error = ""
                            db.commit()
                            summary[ex.code] = {
                                "status": "connected",
                                "ads": len(ads),
                                "latency_ms": latency_ms,
                            }
                            _log(db, "INFO", f"collector.{ex.code}", f"Collected {len(ads)} live P2P ads in {latency_ms}ms")
                        elif ex.supports_inr_spot:
                            tickers = await adapter.fetch_spot_tickers()
                            latency_ms = int((time.perf_counter() - t0) * 1000)
                            self._persist_spot_tickers(db, tickers)
                            ex.status = "connected"
                            ex.last_success_at = datetime.now(timezone.utc)
                            ex.last_latency_ms = latency_ms
                            ex.ads_collected_last = len(tickers)
                            ex.last_error = ""
                            db.commit()
                            summary[ex.code] = {
                                "status": "connected",
                                "tickers": len(tickers),
                                "latency_ms": latency_ms,
                            }
                            _log(db, "INFO", f"collector.{ex.code}", f"Collected {len(tickers)} live spot tickers in {latency_ms}ms")
                    except Exception as exc:
                        db.rollback()
                        latency_ms = int((time.perf_counter() - t0) * 1000)
                        err_text = redact_secrets(f"{type(exc).__name__}: {exc}")[:500]
                        ex.status = "error"
                        ex.last_error_at = datetime.now(timezone.utc)
                        ex.last_error = err_text
                        ex.last_latency_ms = latency_ms
                        db.commit()
                        summary[ex.code] = {"status": "error", "error": err_text}
                        _log(db, "ERROR", f"collector.{ex.code}", err_text)

                # Recompute & persist top live arbitrage opportunities
                self._refresh_opportunities(db)
                self.last_cycle_at = datetime.now(timezone.utc)
                self.last_cycle_status = "ok"
                self.total_cycles += 1
            finally:
                db.close()
            return summary

    def _persist_p2p_ads(self, db: Session, exchange_code: str, ads) -> None:
        now = datetime.now(timezone.utc)
        # Mark previous live ads for this exchange inactive so stale/removed ads are distinguished
        db.query(P2PAdvertisement).filter(
            P2PAdvertisement.exchange_code == exchange_code,
            P2PAdvertisement.data_source == "live",
        ).update({"is_active": False})

        buy_prices: List[Decimal] = []
        sell_prices: List[Decimal] = []
        buy_liq = Decimal("0")
        sell_liq = Decimal("0")
        pending_ads: Dict[tuple, P2PAdvertisement] = {}
        pending_merchants: Dict[tuple, MerchantProfile] = {}

        for ad in ads:
            ad_key = (ad.exchange_code, ad.adv_id, ad.direction)
            existing = pending_ads.get(ad_key) or (
                db.query(P2PAdvertisement)
                .filter(
                    P2PAdvertisement.exchange_code == ad.exchange_code,
                    P2PAdvertisement.adv_id == ad.adv_id,
                    P2PAdvertisement.direction == ad.direction,
                )
                .first()
            )
            payload = dict(
                merchant_id=ad.merchant_id,
                merchant_name=ad.merchant_name,
                asset=ad.asset,
                fiat=ad.fiat,
                price=str(ad.price),
                available_qty=str(ad.available_qty),
                min_order_fiat=str(ad.min_order_fiat),
                max_order_fiat=str(ad.max_order_fiat),
                payment_methods=json.dumps(ad.payment_methods),
                is_verified_merchant=ad.is_verified_merchant,
                completed_orders=ad.completed_orders,
                completion_rate=ad.completion_rate,
                positive_feedback=ad.positive_feedback,
                avg_release_minutes=ad.avg_release_minutes,
                avg_pay_minutes=ad.avg_pay_minutes,
                terms=ad.terms,
                adv_url=ad.adv_url,
                data_source=ad.data_source,
                source_timestamp=ad.source_timestamp,
                fetched_at=now,
                is_active=True,
                restrictions=ad.restrictions,
            )
            if existing:
                for k, v in payload.items():
                    setattr(existing, k, v)
                pending_ads[ad_key] = existing
            else:
                obj = P2PAdvertisement(
                    exchange_code=ad.exchange_code,
                    adv_id=ad.adv_id,
                    direction=ad.direction,
                    **payload,
                )
                db.add(obj)
                pending_ads[ad_key] = obj

            if ad.direction == "BUY":
                buy_prices.append(ad.price)
                buy_liq += ad.available_qty
            else:
                sell_prices.append(ad.price)
                sell_liq += ad.available_qty

            # Upsert merchant intelligence profile (deduplicated within batch)
            m_key = (ad.exchange_code, ad.merchant_name)
            m = pending_merchants.get(m_key) or (
                db.query(MerchantProfile)
                .filter(
                    MerchantProfile.exchange_code == ad.exchange_code,
                    MerchantProfile.merchant_name == ad.merchant_name,
                )
                .first()
            )
            if m:
                m.is_verified = ad.is_verified_merchant
                m.completed_orders = max(m.completed_orders or 0, ad.completed_orders)
                m.completion_rate = ad.completion_rate
                m.positive_feedback = ad.positive_feedback or m.positive_feedback
                m.observations = (m.observations or 0) + 1
                m.last_seen_at = now
                m.avg_price_inr = str(ad.price)
                pending_merchants[m_key] = m
            else:
                m_obj = MerchantProfile(
                    exchange_code=ad.exchange_code,
                    merchant_id=ad.merchant_id,
                    merchant_name=ad.merchant_name,
                    is_verified=ad.is_verified_merchant,
                    completed_orders=ad.completed_orders,
                    completion_rate=ad.completion_rate,
                    positive_feedback=ad.positive_feedback,
                    avg_price_inr=str(ad.price),
                    observations=1,
                    first_seen_at=now,
                    last_seen_at=now,
                )
                db.add(m_obj)
                pending_merchants[m_key] = m_obj

        if buy_prices or sell_prices:
            best_buy = min(buy_prices) if buy_prices else None
            best_sell = max(sell_prices) if sell_prices else None
            mid = ((best_buy + best_sell) / Decimal("2")) if (best_buy and best_sell) else None
            db.add(
                MarketQuoteSnapshot(
                    exchange_code=exchange_code,
                    market_type="p2p",
                    asset="USDT",
                    fiat="INR",
                    best_buy_price=str(best_buy) if best_buy else None,
                    best_sell_price=str(best_sell) if best_sell else None,
                    mid_price=str(mid) if mid else None,
                    buy_liquidity_usdt=str(buy_liq),
                    sell_liquidity_usdt=str(sell_liq),
                    buy_ad_count=len(buy_prices),
                    sell_ad_count=len(sell_prices),
                    data_source="live",
                    recorded_at=now,
                )
            )
        db.commit()

    def _persist_spot_tickers(self, db: Session, tickers) -> None:
        now = datetime.now(timezone.utc)
        for t in tickers:
            existing = (
                db.query(SpotTicker)
                .filter(SpotTicker.exchange_code == t.exchange_code, SpotTicker.symbol == t.symbol)
                .first()
            )
            payload = dict(
                bid=str(t.bid),
                ask=str(t.ask),
                last_price=str(t.last_price),
                high_24h=str(t.high_24h),
                low_24h=str(t.low_24h),
                volume_24h=str(t.volume_24h),
                change_24h_pct=str(t.change_24h_pct),
                data_source=t.data_source,
                fetched_at=now,
            )
            if existing:
                for k, v in payload.items():
                    setattr(existing, k, v)
            else:
                db.add(SpotTicker(exchange_code=t.exchange_code, symbol=t.symbol, **payload))

            if t.symbol == "USDTINR":
                db.add(
                    MarketQuoteSnapshot(
                        exchange_code=t.exchange_code,
                        market_type="spot",
                        asset="USDT",
                        fiat="INR",
                        best_buy_price=str(t.ask),
                        best_sell_price=str(t.bid),
                        mid_price=str(t.last_price),
                        buy_liquidity_usdt="0",
                        sell_liquidity_usdt="0",
                        buy_ad_count=1,
                        sell_ad_count=1,
                        data_source="live",
                        recorded_at=now,
                    )
                )
        db.commit()

    def _refresh_opportunities(self, db: Session) -> None:
        now = datetime.now(timezone.utc)
        active_ads = db.query(P2PAdvertisement).filter(P2PAdvertisement.is_active == True).all()  # noqa: E712
        buy_ads = []
        sell_ads = []
        for a in active_ads:
            row = {
                "exchange_code": a.exchange_code,
                "adv_id": a.adv_id,
                "merchant_name": a.merchant_name,
                "price": a.price,
                "available_qty": a.available_qty,
                "min_order_fiat": a.min_order_fiat,
                "max_order_fiat": a.max_order_fiat,
                "payment_methods": json.loads(a.payment_methods or "[]"),
                "is_verified_merchant": a.is_verified_merchant,
                "completed_orders": a.completed_orders,
                "completion_rate": a.completion_rate,
                "adv_url": a.adv_url,
                "restrictions": a.restrictions,
                "data_source": a.data_source,
                "fetched_at": a.fetched_at,
            }
            if a.direction == "BUY":
                buy_ads.append(row)
            else:
                sell_ads.append(row)

        net_rows = [
            {
                "exchange_code": n.exchange_code,
                "network": n.network,
                "withdrawal_fee": n.withdrawal_fee,
                "deposit_fee": n.deposit_fee,
                "min_withdrawal": n.min_withdrawal,
                "min_deposit": n.min_deposit,
                "deposit_enabled": n.deposit_enabled,
                "withdrawal_enabled": n.withdrawal_enabled,
                "estimated_minutes": n.estimated_minutes,
                "required_confirmations": n.required_confirmations,
                "source": n.source,
            }
            for n in db.query(NetworkFee).filter(NetworkFee.asset == "USDT").all()
        ]

        opps = scan_arbitrage_opportunities(
            buy_ads=buy_ads,
            sell_ads=sell_ads,
            network_rows=net_rows,
            capital_inr=Decimal("100000"),
            max_results=30,
            now=now,
        )

        # Mark previous active opportunities inactive before storing fresh snapshot
        db.query(ArbitrageOpportunity).filter(ArbitrageOpportunity.is_active == True).update(  # noqa: E712
            {"is_active": False, "ended_at": now}
        )
        for o in opps[:15]:
            db.add(
                ArbitrageOpportunity(
                    route_key=o["route_key"],
                    buy_exchange=o["buy_exchange"],
                    sell_exchange=o["sell_exchange"],
                    strategy=o["strategy"],
                    buy_adv_id=o["buy_adv_id"],
                    sell_adv_id=o["sell_adv_id"],
                    buy_merchant=o["buy_merchant"],
                    sell_merchant=o["sell_merchant"],
                    buy_price=o["buy_price"],
                    sell_price=o["sell_price"],
                    deployable_capital_inr=o["deployable_capital_inr"],
                    usdt_purchased=o["usdt_purchased"],
                    network=o["network"],
                    withdrawal_fee_usdt=o["withdrawal_fee_usdt"],
                    gross_spread_inr=o["gross_spread_inr"],
                    gross_spread_pct=o["gross_spread_pct"],
                    economic_profit_inr=o["economic_profit_inr"],
                    estimated_tax_inr=o["estimated_tax_inr"],
                    tds_withheld_inr=o["tds_withheld_inr"],
                    after_tax_profit_inr=o["after_tax_profit_inr"],
                    net_roi_pct=o["net_roi_pct"],
                    classification=o["classification"],
                    score=o["score"],
                    data_age_seconds=o["data_age_seconds"],
                    details_json=json.dumps(o),
                    started_at=now,
                    last_seen_at=now,
                    is_active=True,
                )
            )
        db.commit()


collector = MarketDataCollector()
