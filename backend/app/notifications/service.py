"""Alert rule evaluation and optional Telegram notification dispatcher."""
from __future__ import annotations

import logging
from datetime import datetime, timezone
from decimal import Decimal
from typing import List

import httpx
from sqlalchemy.orm import Session

from app.config.settings import get_settings
from app.models.entities import AlertHistory, AlertRule

logger = logging.getLogger(__name__)


async def send_telegram_message(text: str) -> bool:
    s = get_settings()
    if not s.telegram_bot_token or not s.telegram_chat_id:
        return False
    url = f"https://api.telegram.org/bot{s.telegram_bot_token}/sendMessage"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                json={"chat_id": s.telegram_chat_id, "text": text, "disable_web_page_preview": True},
            )
            return resp.status_code == 200
    except Exception as exc:
        logger.warning("Telegram alert failed: %s", type(exc).__name__)
        return False


def evaluate_alert_rules(db: Session, opportunities: List[dict]) -> List[AlertHistory]:
    """Evaluate active alert rules with cooldown and deduplication."""
    now = datetime.now(timezone.utc)
    rules = db.query(AlertRule).filter(AlertRule.enabled == True).all()  # noqa: E712
    triggered: List[AlertHistory] = []

    for rule in rules:
        if rule.last_triggered_at:
            last_ts = rule.last_triggered_at
            if last_ts.tzinfo is None:
                last_ts = last_ts.replace(tzinfo=timezone.utc)
            if (now - last_ts).total_seconds() < rule.cooldown_seconds:
                continue

        threshold = Decimal(str(rule.threshold))
        for opp in opportunities:
            if opp.get("classification") != "potentially_executable":
                continue
            if rule.exchange_filter and rule.exchange_filter.lower() not in opp.get("route_key", "").lower():
                continue

            matched = False
            if rule.condition_type == "net_profit_gt" and Decimal(opp["after_tax_profit_inr"]) > threshold:
                matched = True
            elif rule.condition_type == "roi_gt" and Decimal(opp["net_roi_pct"]) > threshold:
                matched = True
            elif rule.condition_type == "buy_price_lt" and Decimal(opp["buy_price"]) < threshold:
                matched = True
            elif rule.condition_type == "sell_price_gt" and Decimal(opp["sell_price"]) > threshold:
                matched = True

            if matched:
                dedup = f"{rule.id}:{opp['route_key']}:{opp['buy_price']}:{opp['sell_price']}"
                msg = (
                    f"ELVARIS ARBITRAGE ALERT | {opp['buy_exchange'].upper()} -> {opp['sell_exchange'].upper()} | "
                    f"Buy ₹{opp['buy_price']} | Sell ₹{opp['sell_price']} | "
                    f"Est After-Tax ₹{opp['after_tax_profit_inr']} ({opp['net_roi_pct']}%) | "
                    f"Net: {opp['network']} | Age: {opp['data_age_seconds']}s"
                )
                hist = AlertHistory(
                    rule_id=rule.id,
                    title=rule.name,
                    message=msg,
                    severity="success",
                    dedup_key=dedup,
                )
                db.add(hist)
                rule.last_triggered_at = now
                triggered.append(hist)
                break

    if triggered:
        db.commit()
    return triggered
