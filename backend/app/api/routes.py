"""Complete REST API routes for Elvaris Arbitrage Terminal."""
from __future__ import annotations

import csv
import io
import json
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.adapters.manual_import.adapter import build_manual_ad
from app.arbitrage.engine import (
    ad_matches_conditions,
    ad_matches_payment,
    calculate_profitability,
    parse_restrictions,
    scan_arbitrage_opportunities,
)
from app.backtesting.engine import evaluate_delayed_execution
from app.database.session import get_db
from app.fees.optimizer import find_compatible_networks
from app.market_data.collector import collector
from app.models.entities import (
    AlertHistory,
    AlertRule,
    ApiCredential,
    ArbitrageOpportunity,
    BankTransaction,
    Exchange,
    MarketQuoteSnapshot,
    MerchantProfile,
    NetworkFee,
    P2PAdvertisement,
    PortfolioBalance,
    SpotTicker,
    SystemLog,
    TradeJournalEntry,
    UserSetting,
)
from app.security.crypto import encrypt_secret, mask_key, redact_secrets
from app.tax.engine import TaxConfig, estimate_vda_tax

router = APIRouter(prefix="/api/v1")


def _iso(dt: datetime | None) -> str | None:
    if not dt:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _age_seconds(dt: datetime | None) -> int:
    if not dt:
        return 99999
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return max(0, int((datetime.now(timezone.utc) - dt).total_seconds()))


def _dec(v: Any, default: str = "0") -> Decimal:
    try:
        return Decimal(str(v))
    except Exception:
        return Decimal(default)


def _direct_ad_url(
    exchange_code: str,
    merchant_id: str | None,
    direction: str,
    asset: str = "USDT",
    fiat: str = "INR",
    fallback_url: str | None = "",
) -> str:
    """Resolve direct merchant/advertiser profile URL when merchant_id is available."""
    ex = (exchange_code or "").lower()
    mid = (merchant_id or "").strip()
    if ex == "binance" and mid:
        return f"https://p2p.binance.com/en/advertiserDetail?advertiserNo={mid}"
    if ex == "bybit" and mid and mid != "0":
        return f"https://www.bybit.com/en/p2p/profile/{mid}/{asset}/{fiat}/item"
    return fallback_url or ""


# ──────────────────────────────────────────────
# Health & Collector Control
# ──────────────────────────────────────────────
@router.get("/health")
def health(db: Session = Depends(get_db)):
    connected = db.query(Exchange).filter(Exchange.status == "connected").count()
    return {
        "status": "ok",
        "service": "Elvaris Arbitrage Terminal",
        "company": "Elvaris Capital",
        "collector_cycles": collector.total_cycles,
        "last_cycle_at": _iso(collector.last_cycle_at),
        "connected_exchanges": connected,
        "utc_now": _iso(datetime.now(timezone.utc)),
    }


@router.post("/collector/refresh")
async def trigger_refresh():
    result = await collector.collect_once()
    return {"status": "ok", "results": result, "last_cycle_at": _iso(collector.last_cycle_at)}


# ──────────────────────────────────────────────
# Overview Dashboard
# ──────────────────────────────────────────────
@router.get("/overview")
def get_overview(
    capital_inr: float = Query(100000, gt=0),
    payment: Optional[str] = Query(None),
    executable_only: bool = Query(False),
    no_conditions_only: bool = Query(False),
    max_btc: Optional[float] = Query(None, ge=0),
    max_quote_age_seconds: int = Query(180, ge=10),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    exchanges = db.query(Exchange).all()
    connected = [e for e in exchanges if e.status == "connected"]
    stale_exchanges = [
        e for e in connected if not e.last_success_at or _age_seconds(e.last_success_at) > max_quote_age_seconds
    ]

    ads = db.query(P2PAdvertisement).filter(P2PAdvertisement.is_active == True).all()  # noqa: E712
    all_fresh_buys = [a for a in ads if a.direction == "BUY" and _age_seconds(a.fetched_at) <= max_quote_age_seconds]
    all_fresh_sells = [a for a in ads if a.direction == "SELL" and _age_seconds(a.fetched_at) <= max_quote_age_seconds]

    available_payments = sorted({
        m
        for a in all_fresh_buys + all_fresh_sells
        for m in json.loads(a.payment_methods or "[]")
        if m and not str(m).startswith("Method ")
    })

    fresh_buys = [
        a for a in all_fresh_buys
        if ad_matches_payment(json.loads(a.payment_methods or "[]"), payment)
        and ad_matches_conditions(a.restrictions, no_conditions_only=no_conditions_only, max_btc=max_btc)
    ]
    fresh_sells = [
        a for a in all_fresh_sells
        if ad_matches_payment(json.loads(a.payment_methods or "[]"), payment)
        and ad_matches_conditions(a.restrictions, no_conditions_only=no_conditions_only, max_btc=max_btc)
    ]

    cheapest_buy = min(fresh_buys, key=lambda a: _dec(a.price)) if fresh_buys else None
    highest_sell = max(fresh_sells, key=lambda a: _dec(a.price)) if fresh_sells else None

    total_liq = sum((_dec(a.available_qty) for a in fresh_buys + fresh_sells), Decimal("0"))

    # Top live opportunities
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

    buy_dicts = [
        {
            "exchange_code": a.exchange_code,
            "adv_id": a.adv_id,
            "merchant_id": a.merchant_id,
            "merchant_name": a.merchant_name,
            "price": a.price,
            "available_qty": a.available_qty,
            "min_order_fiat": a.min_order_fiat,
            "max_order_fiat": a.max_order_fiat,
            "payment_methods": json.loads(a.payment_methods or "[]"),
            "is_verified_merchant": a.is_verified_merchant,
            "completed_orders": a.completed_orders,
            "completion_rate": a.completion_rate,
            "adv_url": _direct_ad_url(a.exchange_code, a.merchant_id, a.direction, a.asset, a.fiat, a.adv_url),
            "restrictions": a.restrictions,
            "data_source": a.data_source,
            "fetched_at": a.fetched_at,
        }
        for a in fresh_buys
    ]
    sell_dicts = [
        {
            "exchange_code": a.exchange_code,
            "adv_id": a.adv_id,
            "merchant_id": a.merchant_id,
            "merchant_name": a.merchant_name,
            "price": a.price,
            "available_qty": a.available_qty,
            "min_order_fiat": a.min_order_fiat,
            "max_order_fiat": a.max_order_fiat,
            "payment_methods": json.loads(a.payment_methods or "[]"),
            "is_verified_merchant": a.is_verified_merchant,
            "completed_orders": a.completed_orders,
            "completion_rate": a.completion_rate,
            "adv_url": _direct_ad_url(a.exchange_code, a.merchant_id, a.direction, a.asset, a.fiat, a.adv_url),
            "restrictions": a.restrictions,
            "data_source": a.data_source,
            "fetched_at": a.fetched_at,
        }
        for a in fresh_sells
    ]

    opps = scan_arbitrage_opportunities(
        buy_dicts, sell_dicts, net_rows, capital_inr=_dec(capital_inr),
        max_quote_age_seconds=max_quote_age_seconds,
        payment_method=payment,
        executable_only=False,
        no_conditions_only=no_conditions_only,
        max_btc=max_btc,
        max_results=40,
        now=now,
    )
    exec_opps = [o for o in opps if o["classification"] == "potentially_executable"]
    visible_opps = exec_opps if executable_only else opps
    best_opp = exec_opps[0] if exec_opps else (opps[0] if opps else None)

    # Realised journal stats
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    real_trades = db.query(TradeJournalEntry).filter(TradeJournalEntry.ledger_type == "real").all()
    daily_profit = Decimal("0")
    monthly_profit = Decimal("0")
    total_fees = Decimal("0")
    total_tax = Decimal("0")
    total_tds = Decimal("0")
    for t in real_trades:
        ts = t.sell_timestamp or t.created_at
        if ts and ts.tzinfo is None:
            ts = ts.replace(tzinfo=timezone.utc)
        p = _dec(t.after_tax_profit_inr)
        if ts and ts >= today_start:
            daily_profit += p
        if ts and ts >= month_start:
            monthly_profit += p
        total_fees += _dec(t.trading_fees_inr) + (_dec(t.transfer_fee_usdt) * _dec(t.sell_rate_inr))
        total_tax += _dec(t.estimated_tax_inr)
        total_tds += _dec(t.tds_withheld_inr)

    # Portfolio capital
    balances = db.query(PortfolioBalance).all()
    inr_capital = sum((_dec(b.balance) for b in balances if b.asset.upper() == "INR"), Decimal("0"))
    usdt_balance = sum((_dec(b.balance) for b in balances if b.asset.upper() == "USDT"), Decimal("0"))

    # CoinDCX spot USDT/INR reference
    coindcx_spot = (
        db.query(SpotTicker)
        .filter(SpotTicker.exchange_code == "coindcx", SpotTicker.symbol == "USDTINR")
        .first()
    )

    monthly_target = Decimal("500000")
    progress_pct = float((monthly_profit / monthly_target * Decimal("100")).quantize(Decimal("0.01")))

    return {
        "cheapest_buy": {
            "price": cheapest_buy.price,
            "exchange": cheapest_buy.exchange_code,
            "merchant": cheapest_buy.merchant_name,
            "data_age_seconds": _age_seconds(cheapest_buy.fetched_at),
            "url": _direct_ad_url(cheapest_buy.exchange_code, cheapest_buy.merchant_id, cheapest_buy.direction, cheapest_buy.asset, cheapest_buy.fiat, cheapest_buy.adv_url),
        } if cheapest_buy else None,
        "highest_sell": {
            "price": highest_sell.price,
            "exchange": highest_sell.exchange_code,
            "merchant": highest_sell.merchant_name,
            "data_age_seconds": _age_seconds(highest_sell.fetched_at),
            "url": _direct_ad_url(highest_sell.exchange_code, highest_sell.merchant_id, highest_sell.direction, highest_sell.asset, highest_sell.fiat, highest_sell.adv_url),
        } if highest_sell else None,
        "coindcx_usdtinr": {
            "last_price": coindcx_spot.last_price,
            "bid": coindcx_spot.bid,
            "ask": coindcx_spot.ask,
            "data_age_seconds": _age_seconds(coindcx_spot.fetched_at),
        } if coindcx_spot else None,
        "best_opportunity": best_opp,
        "active_opportunities_count": len(exec_opps),
        "connected_exchanges_count": len(connected),
        "total_exchanges_count": len(exchanges),
        "stale_connections_count": len(stale_exchanges),
        "total_available_liquidity_usdt": str(total_liq.quantize(Decimal("0.01"))),
        "available_inr_capital": str(inr_capital.quantize(Decimal("0.01"))),
        "available_usdt_balance": str(usdt_balance.quantize(Decimal("0.01"))),
        "daily_realised_profit_inr": str(daily_profit.quantize(Decimal("0.01"))),
        "monthly_realised_profit_inr": str(monthly_profit.quantize(Decimal("0.01"))),
        "total_fees_paid_inr": str(total_fees.quantize(Decimal("0.01"))),
        "estimated_tax_liability_inr": str(total_tax.quantize(Decimal("0.01"))),
        "tds_withheld_inr": str(total_tds.quantize(Decimal("0.01"))),
        "monthly_target_inr": str(monthly_target),
        "monthly_target_progress_pct": progress_pct,
        "available_payment_methods": available_payments,
        "total_opportunities_count": len(opps),
        "top_opportunities": visible_opps[:20],
        "last_cycle_at": _iso(collector.last_cycle_at),
    }


# ──────────────────────────────────────────────
# P2P Markets Comparison
# ──────────────────────────────────────────────
@router.get("/p2p/ads")
def list_p2p_ads(
    direction: Optional[str] = Query(None),
    exchange: Optional[str] = Query(None),
    payment: Optional[str] = Query(None),
    inr_amount: Optional[float] = Query(None),
    verified_only: bool = Query(False),
    no_conditions_only: bool = Query(False),
    max_btc: Optional[float] = Query(None, ge=0),
    min_completion: float = Query(0.0),
    min_orders: int = Query(0),
    max_age_seconds: int = Query(300),
    sort: str = Query("price_asc"),
    db: Session = Depends(get_db),
):
    q = db.query(P2PAdvertisement).filter(P2PAdvertisement.is_active == True)  # noqa: E712
    if direction and direction.upper() in ("BUY", "SELL"):
        q = q.filter(P2PAdvertisement.direction == direction.upper())
    if exchange and exchange.lower() != "all":
        codes = [c.strip().lower() for c in exchange.split(",") if c.strip()]
        q = q.filter(P2PAdvertisement.exchange_code.in_(codes))
    if verified_only:
        q = q.filter(P2PAdvertisement.is_verified_merchant == True)  # noqa: E712

    rows = q.all()
    out = []
    for r in rows:
        age = _age_seconds(r.fetched_at)
        if r.data_source == "live" and age > max_age_seconds:
            freshness = "stale"
        else:
            freshness = r.data_source
        methods = json.loads(r.payment_methods or "[]")
        if not ad_matches_payment(methods, payment):
            continue
        if not ad_matches_conditions(r.restrictions, no_conditions_only=no_conditions_only, max_btc=max_btc):
            continue
        parsed_restrictions = parse_restrictions(r.restrictions)
        if r.completion_rate < min_completion or r.completed_orders < min_orders:
            continue
        if inr_amount is not None and inr_amount > 0:
            amt = _dec(inr_amount)
            if _dec(r.min_order_fiat) > 0 and amt < _dec(r.min_order_fiat):
                continue
            if _dec(r.max_order_fiat) > 0 and amt > _dec(r.max_order_fiat):
                continue

        out.append({
            "id": r.id,
            "exchange_code": r.exchange_code,
            "adv_id": r.adv_id,
            "merchant_name": r.merchant_name,
            "asset": r.asset,
            "fiat": r.fiat,
            "direction": r.direction,
            "price": r.price,
            "available_qty": r.available_qty,
            "min_order_fiat": r.min_order_fiat,
            "max_order_fiat": r.max_order_fiat,
            "payment_methods": methods,
            "is_verified_merchant": r.is_verified_merchant,
            "completed_orders": r.completed_orders,
            "completion_rate": r.completion_rate,
            "positive_feedback": r.positive_feedback,
            "avg_pay_minutes": r.avg_pay_minutes,
            "terms": r.terms,
            "adv_url": _direct_ad_url(r.exchange_code, r.merchant_id, r.direction, r.asset, r.fiat, r.adv_url),
            "restrictions": parsed_restrictions,
            "data_source": freshness,
            "is_stale": freshness == "stale",
            "fetched_at": _iso(r.fetched_at),
            "data_age_seconds": age,
        })

    if sort == "price_desc":
        out.sort(key=lambda x: _dec(x["price"]), reverse=True)
    elif sort == "liquidity_desc":
        out.sort(key=lambda x: _dec(x["available_qty"]), reverse=True)
    elif sort == "completion_desc":
        out.sort(key=lambda x: x["completion_rate"], reverse=True)
    else:
        out.sort(key=lambda x: _dec(x["price"]))

    return {"count": len(out), "items": out}


class ManualQuotePayload(BaseModel):
    exchange_code: str
    direction: str = Field(..., pattern="^(BUY|SELL)$")
    price: float = Field(..., gt=0)
    available_qty: float = Field(..., gt=0)
    min_order_fiat: float = Field(0, ge=0)
    max_order_fiat: float = Field(0, ge=0)
    merchant_name: str = "Manual Quote"
    payment_methods: List[str] = ["IMPS"]
    adv_url: str = ""
    terms: str = ""


@router.post("/p2p/manual-quote")
def add_manual_quote(payload: ManualQuotePayload, db: Session = Depends(get_db)):
    ad = build_manual_ad(
        exchange_code=payload.exchange_code.lower(),
        direction=payload.direction,
        price=_dec(payload.price),
        available_qty=_dec(payload.available_qty),
        min_order_fiat=_dec(payload.min_order_fiat),
        max_order_fiat=_dec(payload.max_order_fiat),
        merchant_name=payload.merchant_name,
        payment_methods=payload.payment_methods,
        adv_url=payload.adv_url,
        terms=payload.terms,
    )
    row = P2PAdvertisement(
        exchange_code=ad.exchange_code,
        adv_id=ad.adv_id,
        merchant_id=ad.merchant_id,
        merchant_name=ad.merchant_name,
        asset=ad.asset,
        fiat=ad.fiat,
        direction=ad.direction,
        price=str(ad.price),
        available_qty=str(ad.available_qty),
        min_order_fiat=str(ad.min_order_fiat),
        max_order_fiat=str(ad.max_order_fiat),
        payment_methods=json.dumps(ad.payment_methods),
        is_verified_merchant=False,
        terms=ad.terms,
        adv_url=ad.adv_url,
        data_source="manual",
        source_timestamp=ad.source_timestamp,
        fetched_at=ad.fetched_at,
        is_active=True,
        restrictions=ad.restrictions,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"status": "created", "id": row.id, "adv_id": row.adv_id, "data_source": "manual"}


# ──────────────────────────────────────────────
# Spot Markets
# ──────────────────────────────────────────────
@router.get("/spot/tickers")
def list_spot_tickers(db: Session = Depends(get_db)):
    rows = db.query(SpotTicker).order_by(SpotTicker.exchange_code, SpotTicker.symbol).all()
    return {
        "count": len(rows),
        "items": [
            {
                "exchange_code": r.exchange_code,
                "symbol": r.symbol,
                "bid": r.bid,
                "ask": r.ask,
                "last_price": r.last_price,
                "high_24h": r.high_24h,
                "low_24h": r.low_24h,
                "volume_24h": r.volume_24h,
                "change_24h_pct": r.change_24h_pct,
                "data_source": r.data_source,
                "fetched_at": _iso(r.fetched_at),
                "data_age_seconds": _age_seconds(r.fetched_at),
            }
            for r in rows
        ],
    }


# ──────────────────────────────────────────────
# Arbitrage Scanner
# ──────────────────────────────────────────────
@router.get("/arbitrage/scan")
def scan_arbitrage(
    capital_inr: float = Query(100000, gt=0),
    payment: Optional[str] = Query(None),
    executable_only: bool = Query(False),
    no_conditions_only: bool = Query(False),
    max_btc: Optional[float] = Query(None, ge=0),
    min_profit_inr: float = Query(0),
    max_quote_age_seconds: int = Query(180, ge=10),
    min_completion_rate: float = Query(0.0),
    min_completed_orders: int = Query(0),
    verified_only: bool = Query(False),
    allow_same_exchange: bool = Query(True),
    tds_applicable: bool = Query(True),
    rank_mode: str = Query("score"),
    db: Session = Depends(get_db),
):
    ads = db.query(P2PAdvertisement).filter(P2PAdvertisement.is_active == True).all()  # noqa: E712
    buy_ads, sell_ads = [], []
    for a in ads:
        d = {
            "exchange_code": a.exchange_code,
            "adv_id": a.adv_id,
            "merchant_id": a.merchant_id,
            "merchant_name": a.merchant_name,
            "price": a.price,
            "available_qty": a.available_qty,
            "min_order_fiat": a.min_order_fiat,
            "max_order_fiat": a.max_order_fiat,
            "payment_methods": json.loads(a.payment_methods or "[]"),
            "is_verified_merchant": a.is_verified_merchant,
            "completed_orders": a.completed_orders,
            "completion_rate": a.completion_rate,
            "adv_url": _direct_ad_url(a.exchange_code, a.merchant_id, a.direction, a.asset, a.fiat, a.adv_url),
            "restrictions": a.restrictions,
            "data_source": a.data_source,
            "fetched_at": a.fetched_at,
        }
        (buy_ads if a.direction == "BUY" else sell_ads).append(d)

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
        capital_inr=_dec(capital_inr),
        min_profit_inr=_dec(min_profit_inr),
        max_quote_age_seconds=max_quote_age_seconds,
        min_completion_rate=min_completion_rate,
        min_completed_orders=min_completed_orders,
        verified_only=verified_only,
        allow_same_exchange=allow_same_exchange,
        payment_method=payment,
        executable_only=executable_only,
        no_conditions_only=no_conditions_only,
        max_btc=max_btc,
        tax_config=TaxConfig(tds_applicable=tds_applicable),
        max_results=60,
    )

    if rank_mode == "profit":
        opps.sort(key=lambda r: _dec(r["after_tax_profit_inr"]), reverse=True)
    elif rank_mode == "roi":
        opps.sort(key=lambda r: _dec(r["net_roi_pct"]), reverse=True)
    elif rank_mode == "lowest_cost":
        opps.sort(key=lambda r: _dec(r["total_charges_inr"]))
    elif rank_mode == "fastest":
        opps.sort(key=lambda r: int(r["estimated_transfer_minutes"]))

    exec_count = sum(1 for o in opps if o["classification"] == "potentially_executable")
    return {
        "count": len(opps),
        "executable_count": exec_count,
        "capital_inr": capital_inr,
        "payment": payment or "all",
        "items": opps,
    }


# ──────────────────────────────────────────────
# Profit Calculator & Monthly Simulator
# ──────────────────────────────────────────────
class ProfitCalcPayload(BaseModel):
    capital_inr: float = Field(100000, gt=0)
    buy_price_inr: float = Field(..., gt=0)
    sell_price_inr: float = Field(..., gt=0)
    withdrawal_fee_usdt: float = Field(0.01, ge=0)
    deposit_fee_usdt: float = Field(0, ge=0)
    buy_platform_fee_pct: float = Field(0, ge=0)
    sell_platform_fee_pct: float = Field(0, ge=0)
    payment_charge_inr: float = Field(0, ge=0)
    other_charges_inr: float = Field(0, ge=0)
    tds_applicable: bool = True
    surcharge_rate: float = Field(0, ge=0)
    allow_fee_deduction: bool = False
    trades_per_day: int = Field(2, ge=1)
    trading_days_per_month: int = Field(25, ge=1, le=31)
    success_rate_pct: float = Field(85, ge=1, le=100)
    monthly_target_inr: float = Field(500000, gt=0)


@router.post("/calculator/simulate")
def simulate_profit(p: ProfitCalcPayload):
    tax_cfg = TaxConfig(
        surcharge_rate=_dec(p.surcharge_rate),
        tds_applicable=p.tds_applicable,
        allow_fee_deduction=p.allow_fee_deduction,
    )
    b = calculate_profitability(
        capital_inr=_dec(p.capital_inr),
        buy_price_inr=_dec(p.buy_price_inr),
        sell_price_inr=_dec(p.sell_price_inr),
        withdrawal_fee_usdt=_dec(p.withdrawal_fee_usdt),
        deposit_fee_usdt=_dec(p.deposit_fee_usdt),
        buy_platform_fee_pct=_dec(p.buy_platform_fee_pct),
        sell_platform_fee_pct=_dec(p.sell_platform_fee_pct),
        payment_charge_inr=_dec(p.payment_charge_inr),
        other_charges_inr=_dec(p.other_charges_inr),
        tax_config=tax_cfg,
    )

    eff_trades_per_day = Decimal(str(p.trades_per_day)) * (Decimal(str(p.success_rate_pct)) / Decimal("100"))
    daily_gross = b.economic_profit_before_tax_inr * eff_trades_per_day
    daily_net = b.after_tax_profit_inr * eff_trades_per_day
    weekly_net = daily_net * Decimal("6")
    monthly_net = daily_net * Decimal(str(p.trading_days_per_month))
    annual_net = monthly_net * Decimal("12")
    monthly_turnover = b.capital_inr * eff_trades_per_day * Decimal(str(p.trading_days_per_month))
    monthly_tds_blocked = b.tds_withheld_inr * eff_trades_per_day * Decimal(str(p.trading_days_per_month))
    target = _dec(p.monthly_target_inr)

    required_trades_for_target = (
        int((target / b.after_tax_profit_inr).to_integral_value(rounding=ROUND_HALF_UP))
        if b.after_tax_profit_inr > Decimal("0")
        else None
    )
    required_capital_for_target = (
        (target / monthly_net * b.capital_inr).quantize(Decimal("0.01"))
        if monthly_net > Decimal("0")
        else None
    )

    return {
        "per_trade": {
            "capital_inr": str(b.capital_inr),
            "gross_usdt_purchased": str(b.gross_usdt_purchased),
            "net_usdt_received": str(b.net_usdt_received),
            "effective_buy_price": str(b.effective_buy_price),
            "gross_sale_proceeds_inr": str(b.gross_sale_proceeds_inr),
            "total_charges_inr": str(b.total_transaction_charges_inr),
            "gross_spread_per_usdt": str(b.gross_spread_per_usdt),
            "gross_spread_pct": str(b.gross_spread_pct),
            "economic_profit_before_tax_inr": str(b.economic_profit_before_tax_inr),
            "taxable_gain_inr": str(b.taxable_gain_inr),
            "estimated_income_tax_inr": str(b.estimated_income_tax_inr),
            "estimated_surcharge_inr": str(b.estimated_surcharge_inr),
            "estimated_cess_inr": str(b.estimated_cess_inr),
            "estimated_final_tax_inr": str(b.estimated_final_tax_inr),
            "tds_withheld_inr": str(b.tds_withheld_inr),
            "immediate_bank_receipt_inr": str(b.immediate_bank_receipt_inr),
            "after_tax_profit_inr": str(b.after_tax_profit_inr),
            "net_roi_pct": str(b.net_roi_pct),
            "break_even_sell_price": str(b.break_even_sell_price),
            "max_affordable_buy_price": str(b.max_affordable_buy_price),
            "max_acceptable_withdrawal_fee_usdt": str(b.max_acceptable_withdrawal_fee_usdt),
        },
        "projections": {
            "daily_gross_profit_inr": str(daily_gross.quantize(Decimal("0.01"))),
            "daily_after_tax_profit_inr": str(daily_net.quantize(Decimal("0.01"))),
            "weekly_after_tax_profit_inr": str(weekly_net.quantize(Decimal("0.01"))),
            "monthly_after_tax_profit_inr": str(monthly_net.quantize(Decimal("0.01"))),
            "annual_after_tax_profit_inr": str(annual_net.quantize(Decimal("0.01"))),
            "monthly_turnover_inr": str(monthly_turnover.quantize(Decimal("0.01"))),
            "estimated_monthly_tds_blocked_inr": str(monthly_tds_blocked.quantize(Decimal("0.01"))),
            "estimated_bank_tx_count_monthly": int((eff_trades_per_day * Decimal(str(p.trading_days_per_month)) * 2).to_integral_value()),
            "required_successful_trades_monthly": required_trades_for_target,
            "required_capital_for_target_inr": str(required_capital_for_target) if required_capital_for_target else None,
            "scenarios": {
                "pessimistic_monthly_inr": str((monthly_net * Decimal("0.55")).quantize(Decimal("0.01"))),
                "base_monthly_inr": str(monthly_net.quantize(Decimal("0.01"))),
                "optimistic_monthly_inr": str((monthly_net * Decimal("1.25")).quantize(Decimal("0.01"))),
            },
            "disclaimer": "Theoretical scenario only. Not demonstrated achievable performance. Verify liquidity, spreads, transfer delays, and bank limits.",
        },
    }


# ──────────────────────────────────────────────
# Network Fees & Compatibility Matrix
# ──────────────────────────────────────────────
@router.get("/networks")
def list_network_fees(db: Session = Depends(get_db)):
    rows = db.query(NetworkFee).order_by(NetworkFee.exchange_code, NetworkFee.network).all()
    return {
        "count": len(rows),
        "items": [
            {
                "id": r.id,
                "exchange_code": r.exchange_code,
                "asset": r.asset,
                "network": r.network,
                "withdrawal_fee": r.withdrawal_fee,
                "deposit_fee": r.deposit_fee,
                "min_withdrawal": r.min_withdrawal,
                "min_deposit": r.min_deposit,
                "deposit_enabled": r.deposit_enabled,
                "withdrawal_enabled": r.withdrawal_enabled,
                "estimated_minutes": r.estimated_minutes,
                "required_confirmations": r.required_confirmations,
                "source": r.source,
                "verified_at": _iso(r.verified_at),
            }
            for r in rows
        ],
    }


@router.get("/networks/compare")
def compare_networks(
    buy_exchange: str = Query("binance"),
    sell_exchange: str = Query("bybit"),
    usdt_price_inr: float = Query(100),
    usdt_qty: float = Query(1000),
    db: Session = Depends(get_db),
):
    rows = [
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
    opts = find_compatible_networks(
        buy_exchange.lower(), sell_exchange.lower(), rows, _dec(usdt_price_inr), _dec(usdt_qty)
    )
    return {
        "buy_exchange": buy_exchange,
        "sell_exchange": sell_exchange,
        "compatible_count": len(opts),
        "options": [
            {
                "network": o.network,
                "withdrawal_fee_usdt": str(o.withdrawal_fee_usdt),
                "deposit_fee_usdt": str(o.deposit_fee_usdt),
                "total_fee_usdt": str(o.total_fee_usdt),
                "estimated_cost_inr": str(o.estimated_cost_inr),
                "estimated_minutes": o.estimated_minutes,
                "required_confirmations": o.required_confirmations,
                "source": o.source,
            }
            for o in opts
        ],
    }


class NetworkUpdatePayload(BaseModel):
    withdrawal_fee: str
    deposit_fee: str = "0.0"
    deposit_enabled: bool = True
    withdrawal_enabled: bool = True
    estimated_minutes: int = 5


@router.put("/networks/{fee_id}")
def update_network_fee(fee_id: int, p: NetworkUpdatePayload, db: Session = Depends(get_db)):
    row = db.query(NetworkFee).filter(NetworkFee.id == fee_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Network fee row not found")
    row.withdrawal_fee = str(_dec(p.withdrawal_fee))
    row.deposit_fee = str(_dec(p.deposit_fee))
    row.deposit_enabled = p.deposit_enabled
    row.withdrawal_enabled = p.withdrawal_enabled
    row.estimated_minutes = p.estimated_minutes
    row.source = "manual_estimate"
    row.verified_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "updated", "id": fee_id}


# ──────────────────────────────────────────────
# Merchant Intelligence
# ──────────────────────────────────────────────
@router.get("/merchants")
def list_merchants(
    exchange: Optional[str] = Query(None),
    verified_only: bool = Query(False),
    db: Session = Depends(get_db),
):
    q = db.query(MerchantProfile)
    if exchange and exchange.lower() != "all":
        q = q.filter(MerchantProfile.exchange_code == exchange.lower())
    if verified_only:
        q = q.filter(MerchantProfile.is_verified == True)  # noqa: E712
    rows = q.order_by(desc(MerchantProfile.completed_orders)).limit(200).all()
    items = []
    for m in rows:
        warnings = []
        if not m.is_verified:
            warnings.append("Unverified counterparty")
        if m.completion_rate < 90:
            warnings.append(f"Low completion rate ({m.completion_rate}%)")
        if m.completed_orders < 50:
            warnings.append("Limited recent order history")
        if m.flagged:
            warnings.append(f"User flagged: {m.flag_reason or 'Review before trading'}")
        items.append({
            "id": m.id,
            "exchange_code": m.exchange_code,
            "merchant_name": m.merchant_name,
            "is_verified": m.is_verified,
            "completed_orders": m.completed_orders,
            "completion_rate": m.completion_rate,
            "positive_feedback": m.positive_feedback,
            "avg_price_inr": m.avg_price_inr,
            "observations": m.observations,
            "flagged": m.flagged,
            "flag_reason": m.flag_reason,
            "user_notes": m.user_notes,
            "warnings": warnings,
            "last_seen_at": _iso(m.last_seen_at),
        })
    return {"count": len(items), "items": items}


# ──────────────────────────────────────────────
# Portfolio & Inventory
# ──────────────────────────────────────────────
@router.get("/portfolio")
def get_portfolio(db: Session = Depends(get_db)):
    rows = db.query(PortfolioBalance).order_by(PortfolioBalance.account_type, PortfolioBalance.label).all()
    inr_total = sum((_dec(r.balance) for r in rows if r.asset.upper() == "INR"), Decimal("0"))
    usdt_total = sum((_dec(r.balance) for r in rows if r.asset.upper() == "USDT"), Decimal("0"))
    tds_total = sum((_dec(r.balance) for r in rows if r.account_type == "tds_receivable"), Decimal("0"))
    return {
        "summary": {
            "total_inr": str(inr_total.quantize(Decimal("0.01"))),
            "total_usdt": str(usdt_total.quantize(Decimal("0.01"))),
            "total_tds_receivable_inr": str(tds_total.quantize(Decimal("0.01"))),
        },
        "items": [
            {
                "id": r.id,
                "account_type": r.account_type,
                "label": r.label,
                "exchange_code": r.exchange_code,
                "asset": r.asset,
                "balance": r.balance,
                "reserved": r.reserved,
                "pending_in": r.pending_in,
                "pending_out": r.pending_out,
                "source": r.source,
                "notes": r.notes,
                "updated_at": _iso(r.updated_at),
            }
            for r in rows
        ],
    }


class BalancePayload(BaseModel):
    account_type: str
    label: str
    exchange_code: str = ""
    asset: str = "INR"
    balance: str
    reserved: str = "0"
    notes: str = ""


@router.post("/portfolio")
def create_balance(p: BalancePayload, db: Session = Depends(get_db)):
    row = PortfolioBalance(
        account_type=p.account_type,
        label=p.label,
        exchange_code=p.exchange_code,
        asset=p.asset.upper(),
        balance=str(_dec(p.balance)),
        reserved=str(_dec(p.reserved)),
        source="manual",
        notes=p.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"status": "created", "id": row.id}


@router.delete("/portfolio/{balance_id}")
def delete_balance(balance_id: int, db: Session = Depends(get_db)):
    row = db.query(PortfolioBalance).filter(PortfolioBalance.id == balance_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Not found")
    db.delete(row)
    db.commit()
    return {"status": "deleted"}


# ──────────────────────────────────────────────
# Historical Analytics & Backtest Check
# ──────────────────────────────────────────────
@router.get("/analytics/history")
def get_history(hours: int = Query(24, ge=1, le=720), db: Session = Depends(get_db)):
    since = datetime.now(timezone.utc) - timedelta(hours=hours)
    snaps = (
        db.query(MarketQuoteSnapshot)
        .filter(MarketQuoteSnapshot.recorded_at >= since)
        .order_by(MarketQuoteSnapshot.recorded_at)
        .all()
    )
    opps = (
        db.query(ArbitrageOpportunity)
        .filter(ArbitrageOpportunity.started_at >= since)
        .order_by(desc(ArbitrageOpportunity.started_at))
        .limit(100)
        .all()
    )
    return {
        "snapshots": [
            {
                "exchange_code": s.exchange_code,
                "market_type": s.market_type,
                "best_buy_price": s.best_buy_price,
                "best_sell_price": s.best_sell_price,
                "mid_price": s.mid_price,
                "buy_liquidity_usdt": s.buy_liquidity_usdt,
                "sell_liquidity_usdt": s.sell_liquidity_usdt,
                "recorded_at": _iso(s.recorded_at),
            }
            for s in snaps
        ],
        "opportunities_count": len(opps),
        "opportunities": [
            {
                "route_key": o.route_key,
                "buy_price": o.buy_price,
                "sell_price": o.sell_price,
                "after_tax_profit_inr": o.after_tax_profit_inr,
                "net_roi_pct": o.net_roi_pct,
                "classification": o.classification,
                "started_at": _iso(o.started_at),
            }
            for o in opps
        ],
    }


# ──────────────────────────────────────────────
# Trade Journal & Export
# ──────────────────────────────────────────────
@router.get("/journal")
def list_trades(ledger_type: Optional[str] = Query(None), db: Session = Depends(get_db)):
    q = db.query(TradeJournalEntry)
    if ledger_type in ("real", "simulated"):
        q = q.filter(TradeJournalEntry.ledger_type == ledger_type)
    rows = q.order_by(desc(TradeJournalEntry.created_at)).all()
    return {
        "count": len(rows),
        "items": [
            {
                "id": r.id,
                "trade_uid": r.trade_uid,
                "ledger_type": r.ledger_type,
                "buy_exchange": r.buy_exchange,
                "sell_exchange": r.sell_exchange,
                "buy_merchant": r.buy_merchant,
                "sell_merchant": r.sell_merchant,
                "buy_rate_inr": r.buy_rate_inr,
                "sell_rate_inr": r.sell_rate_inr,
                "usdt_qty": r.usdt_qty,
                "network": r.network,
                "transfer_fee_usdt": r.transfer_fee_usdt,
                "inr_spent": r.inr_spent,
                "inr_received": r.inr_received,
                "tds_withheld_inr": r.tds_withheld_inr,
                "economic_profit_inr": r.economic_profit_inr,
                "estimated_tax_inr": r.estimated_tax_inr,
                "after_tax_profit_inr": r.after_tax_profit_inr,
                "order_ref": r.order_ref,
                "bank_ref": r.bank_ref,
                "tx_hash": r.tx_hash,
                "notes": r.notes,
                "created_at": _iso(r.created_at),
            }
            for r in rows
        ],
    }


class TradePayload(BaseModel):
    ledger_type: str = Field("real", pattern="^(real|simulated)$")
    buy_exchange: str
    sell_exchange: str
    buy_merchant: str = ""
    sell_merchant: str = ""
    buy_rate_inr: float = Field(..., gt=0)
    sell_rate_inr: float = Field(..., gt=0)
    usdt_qty: float = Field(..., gt=0)
    network: str = "BEP20"
    transfer_fee_usdt: float = Field(0, ge=0)
    trading_fees_inr: float = Field(0, ge=0)
    tds_applicable: bool = True
    tx_hash: str = ""
    order_ref: str = ""
    bank_ref: str = ""
    notes: str = ""


@router.post("/journal")
def add_trade(p: TradePayload, db: Session = Depends(get_db)):
    inr_spent = _dec(p.buy_rate_inr) * _dec(p.usdt_qty) + _dec(p.trading_fees_inr)
    sellable_usdt = max(Decimal("0"), _dec(p.usdt_qty) - _dec(p.transfer_fee_usdt))
    gross_received = sellable_usdt * _dec(p.sell_rate_inr)
    economic_profit = gross_received - inr_spent
    tax_res = estimate_vda_tax(
        cost_of_acquisition_inr=inr_spent,
        gross_sale_proceeds_inr=gross_received,
        config=TaxConfig(tds_applicable=p.tds_applicable),
    )
    after_tax = economic_profit - tax_res.final_tax_liability

    entry = TradeJournalEntry(
        trade_uid=f"ELV-{uuid.uuid4().hex[:8].upper()}",
        ledger_type=p.ledger_type,
        buy_exchange=p.buy_exchange,
        sell_exchange=p.sell_exchange,
        buy_merchant=p.buy_merchant,
        sell_merchant=p.sell_merchant,
        buy_rate_inr=str(_dec(p.buy_rate_inr)),
        sell_rate_inr=str(_dec(p.sell_rate_inr)),
        usdt_qty=str(_dec(p.usdt_qty)),
        network=p.network,
        transfer_fee_usdt=str(_dec(p.transfer_fee_usdt)),
        trading_fees_inr=str(_dec(p.trading_fees_inr)),
        inr_spent=str(inr_spent.quantize(Decimal("0.01"))),
        inr_received=str(gross_received.quantize(Decimal("0.01"))),
        tds_withheld_inr=str(tax_res.tds_withheld),
        taxable_gain_inr=str(tax_res.taxable_gain),
        economic_profit_inr=str(economic_profit.quantize(Decimal("0.01"))),
        estimated_tax_inr=str(tax_res.final_tax_liability),
        after_tax_profit_inr=str(after_tax.quantize(Decimal("0.01"))),
        tx_hash=p.tx_hash,
        order_ref=p.order_ref,
        bank_ref=p.bank_ref,
        notes=p.notes,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {"status": "created", "trade_uid": entry.trade_uid, "id": entry.id}


@router.get("/journal/export/csv")
def export_journal_csv(db: Session = Depends(get_db)):
    rows = db.query(TradeJournalEntry).order_by(desc(TradeJournalEntry.created_at)).all()
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow([
        "trade_uid", "ledger_type", "buy_exchange", "sell_exchange", "buy_rate_inr",
        "sell_rate_inr", "usdt_qty", "network", "transfer_fee_usdt", "inr_spent",
        "inr_received", "tds_withheld_inr", "economic_profit_inr", "estimated_tax_inr",
        "after_tax_profit_inr", "order_ref", "bank_ref", "tx_hash", "created_at",
    ])
    for r in rows:
        w.writerow([
            r.trade_uid, r.ledger_type, r.buy_exchange, r.sell_exchange, r.buy_rate_inr,
            r.sell_rate_inr, r.usdt_qty, r.network, r.transfer_fee_usdt, r.inr_spent,
            r.inr_received, r.tds_withheld_inr, r.economic_profit_inr, r.estimated_tax_inr,
            r.after_tax_profit_inr, r.order_ref, r.bank_ref, r.tx_hash, _iso(r.created_at),
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=elvaris_trade_journal.csv"},
    )


# ──────────────────────────────────────────────
# Bank Transactions & Reconciliation
# ──────────────────────────────────────────────
@router.get("/banking")
def list_bank_tx(db: Session = Depends(get_db)):
    rows = db.query(BankTransaction).order_by(desc(BankTransaction.tx_date)).limit(200).all()
    in_total = sum((_dec(r.amount_inr) for r in rows if r.direction == "in"), Decimal("0"))
    out_total = sum((_dec(r.amount_inr) for r in rows if r.direction == "out"), Decimal("0"))
    unreconciled = sum(1 for r in rows if r.reconciliation_status != "reconciled")
    return {
        "summary": {
            "count": len(rows),
            "incoming_inr": str(in_total.quantize(Decimal("0.01"))),
            "outgoing_inr": str(out_total.quantize(Decimal("0.01"))),
            "net_cashflow_inr": str((in_total - out_total).quantize(Decimal("0.01"))),
            "unreconciled_count": unreconciled,
        },
        "items": [
            {
                "id": r.id,
                "tx_date": _iso(r.tx_date),
                "direction": r.direction,
                "amount_inr": r.amount_inr,
                "payment_method": r.payment_method,
                "bank_label": r.bank_label,
                "exchange_code": r.exchange_code,
                "merchant_name": r.merchant_name,
                "utr_ref": r.utr_ref,
                "reconciliation_status": r.reconciliation_status,
                "notes": r.notes,
            }
            for r in rows
        ],
    }


class BankTxPayload(BaseModel):
    direction: str = Field(..., pattern="^(in|out)$")
    amount_inr: float = Field(..., gt=0)
    payment_method: str = "IMPS"
    bank_label: str = "Primary Bank"
    exchange_code: str = ""
    merchant_name: str = ""
    utr_ref: str = ""
    notes: str = ""


@router.post("/banking")
def add_bank_tx(p: BankTxPayload, db: Session = Depends(get_db)):
    row = BankTransaction(
        direction=p.direction,
        amount_inr=str(_dec(p.amount_inr)),
        payment_method=p.payment_method,
        bank_label=p.bank_label,
        exchange_code=p.exchange_code,
        merchant_name=p.merchant_name,
        utr_ref=p.utr_ref,
        reconciliation_status="unreconciled",
        notes=p.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"status": "created", "id": row.id}


# ──────────────────────────────────────────────
# Tax & TDS Summary
# ──────────────────────────────────────────────
@router.get("/tax/summary")
def tax_summary(db: Session = Depends(get_db)):
    trades = db.query(TradeJournalEntry).filter(TradeJournalEntry.ledger_type == "real").all()
    gross_sales = sum((_dec(t.inr_received) for t in trades), Decimal("0"))
    total_cost = sum((_dec(t.inr_spent) for t in trades), Decimal("0"))
    taxable_gain = sum((_dec(t.taxable_gain_inr) for t in trades if _dec(t.taxable_gain_inr) > 0), Decimal("0"))
    final_tax = sum((_dec(t.estimated_tax_inr) for t in trades), Decimal("0"))
    tds_withheld = sum((_dec(t.tds_withheld_inr) for t in trades), Decimal("0"))
    net_payable = max(Decimal("0"), final_tax - tds_withheld)
    refund = max(Decimal("0"), tds_withheld - final_tax)
    return {
        "financial_year": "2026-27",
        "trade_count": len(trades),
        "gross_sale_proceeds_inr": str(gross_sales.quantize(Decimal("0.01"))),
        "total_cost_of_acquisition_inr": str(total_cost.quantize(Decimal("0.01"))),
        "taxable_gain_inr": str(taxable_gain.quantize(Decimal("0.01"))),
        "estimated_tax_liability_inr": str(final_tax.quantize(Decimal("0.01"))),
        "tds_withheld_inr": str(tds_withheld.quantize(Decimal("0.01"))),
        "additional_tax_payable_inr": str(net_payable.quantize(Decimal("0.01"))),
        "estimated_tds_refund_inr": str(refund.quantize(Decimal("0.01"))),
        "rules": {
            "section_115bbh_rate": "30% flat + applicable surcharge + 4% Health & Education Cess",
            "section_194s_tds_rate": "1% TDS on qualifying VDA transfers (Rs 50k/10k annual thresholds)",
            "fee_deduction": "Disallowed (only cost of acquisition allowed by default)",
            "loss_set_off": "Prohibited (cannot set off against other VDA or non-VDA income)",
        },
        "disclaimer": "Estimates only for decision support. Consult a qualified Chartered Accountant before filing ITR (Schedule VDA).",
    }


# ──────────────────────────────────────────────
# Alerts
# ──────────────────────────────────────────────
@router.get("/alerts")
def list_alerts(db: Session = Depends(get_db)):
    rules = db.query(AlertRule).order_by(desc(AlertRule.created_at)).all()
    history = db.query(AlertHistory).order_by(desc(AlertHistory.created_at)).limit(50).all()
    return {
        "rules": [
            {
                "id": r.id,
                "name": r.name,
                "condition_type": r.condition_type,
                "threshold": r.threshold,
                "exchange_filter": r.exchange_filter,
                "enabled": r.enabled,
                "cooldown_seconds": r.cooldown_seconds,
                "last_triggered_at": _iso(r.last_triggered_at),
            }
            for r in rules
        ],
        "history": [
            {
                "id": h.id,
                "title": h.title,
                "message": h.message,
                "severity": h.severity,
                "acknowledged": h.acknowledged,
                "created_at": _iso(h.created_at),
            }
            for h in history
        ],
    }


class AlertRulePayload(BaseModel):
    name: str
    condition_type: str = Field(..., pattern="^(net_profit_gt|roi_gt|buy_price_lt|sell_price_gt)$")
    threshold: str
    exchange_filter: str = ""
    cooldown_seconds: int = 300


@router.post("/alerts/rules")
def create_alert_rule(p: AlertRulePayload, db: Session = Depends(get_db)):
    row = AlertRule(
        name=p.name,
        condition_type=p.condition_type,
        threshold=str(_dec(p.threshold)),
        exchange_filter=p.exchange_filter,
        cooldown_seconds=p.cooldown_seconds,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"status": "created", "id": row.id}


# ──────────────────────────────────────────────
# API Connections & Registry
# ──────────────────────────────────────────────
@router.get("/exchanges")
def list_exchanges(db: Session = Depends(get_db)):
    rows = db.query(Exchange).order_by(Exchange.id).all()
    creds = {c.exchange_code: c for c in db.query(ApiCredential).all()}
    return {
        "count": len(rows),
        "items": [
            {
                "code": e.code,
                "name": e.name,
                "category": e.category,
                "website_url": e.website_url,
                "p2p_url": e.p2p_url,
                "fiu_registered": e.fiu_registered,
                "india_eligible": e.india_eligible,
                "supports_inr_p2p": e.supports_inr_p2p,
                "supports_inr_spot": e.supports_inr_spot,
                "supports_crypto_withdrawal": e.supports_crypto_withdrawal,
                "public_api_available": e.public_api_available,
                "p2p_api_type": e.p2p_api_type,
                "requires_merchant_approval": e.requires_merchant_approval,
                "requires_auth_for_p2p": e.requires_auth_for_p2p,
                "websocket_supported": e.websocket_supported,
                "rate_limit_note": e.rate_limit_note,
                "docs_url": e.docs_url,
                "limitations": e.limitations,
                "verified_date": e.verified_date,
                "status": e.status,
                "enabled": e.enabled,
                "poll_interval_seconds": e.poll_interval_seconds,
                "last_success_at": _iso(e.last_success_at),
                "last_latency_ms": e.last_latency_ms,
                "ads_collected_last": e.ads_collected_last,
                "last_error": e.last_error,
                "has_saved_key": e.code in creds and bool(creds[e.code].api_key_enc),
            }
            for e in rows
        ],
    }


class CredentialPayload(BaseModel):
    api_key: str
    api_secret: str = ""
    passphrase: str = ""


@router.post("/exchanges/{code}/credentials")
def save_credentials(code: str, p: CredentialPayload, db: Session = Depends(get_db)):
    ex = db.query(Exchange).filter(Exchange.code == code).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Exchange not found")
    cred = db.query(ApiCredential).filter(ApiCredential.exchange_code == code).first()
    if not cred:
        cred = ApiCredential(exchange_code=code)
        db.add(cred)
    cred.api_key_enc = encrypt_secret(p.api_key)
    cred.api_secret_enc = encrypt_secret(p.api_secret)
    cred.passphrase_enc = encrypt_secret(p.passphrase)
    cred.permissions = "read_only"
    db.commit()
    return {"status": "saved", "exchange_code": code, "masked_key": mask_key(p.api_key)}


# ──────────────────────────────────────────────
# Settings & System Logs
# ──────────────────────────────────────────────
@router.get("/settings")
def get_user_settings(db: Session = Depends(get_db)):
    rows = db.query(UserSetting).all()
    return {r.key: r.value for r in rows}


@router.put("/settings")
def update_user_settings(payload: Dict[str, str], db: Session = Depends(get_db)):
    for k, v in payload.items():
        row = db.query(UserSetting).filter(UserSetting.key == k).first()
        if row:
            row.value = str(v)
        else:
            db.add(UserSetting(key=k, value=str(v)))
    db.commit()
    return {"status": "updated"}


@router.get("/logs")
def get_system_logs(limit: int = Query(100, ge=1, le=500), db: Session = Depends(get_db)):
    rows = db.query(SystemLog).order_by(desc(SystemLog.created_at)).limit(limit).all()
    return {
        "count": len(rows),
        "items": [
            {
                "id": r.id,
                "level": r.level,
                "component": r.component,
                "message": redact_secrets(r.message),
                "created_at": _iso(r.created_at),
            }
            for r in rows
        ],
    }
