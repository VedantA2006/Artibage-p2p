"""FastAPI entry point for Elvaris Arbitrage Terminal backend."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config.settings import LOGS_DIR, get_settings
from app.database.session import SessionLocal, init_db
from app.market_data.collector import collector, seed_registry_and_fees

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler(LOGS_DIR / "elvaris_backend.log", encoding="utf-8"),
    ],
)
logger = logging.getLogger("elvaris.main")
scheduler = AsyncIOScheduler()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    init_db()
    db = SessionLocal()
    try:
        seed_registry_and_fees(db)
    finally:
        db.close()

    # Initial immediate live market data collection
    try:
        summary = await collector.collect_once()
        logger.info("Initial live market collection finished: %s", summary)
    except Exception as exc:
        logger.warning("Initial collection failed (will retry automatically): %s", exc)

    interval = max(15, settings.default_poll_interval_seconds)
    scheduler.add_job(
        collector.collect_once,
        "interval",
        seconds=interval,
        id="market_collector",
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    logger.info("Elvaris backend started with %ss polling interval", interval)
    yield
    scheduler.shutdown(wait=False)


settings = get_settings()
app = FastAPI(
    title="Elvaris Arbitrage Terminal API",
    description="Proprietary cryptocurrency arbitrage intelligence platform by Elvaris Capital",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_origin,
        "http://127.0.0.1:3000",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.get("/")
def root():
    return {
        "name": "Elvaris Arbitrage Terminal",
        "company": "Elvaris Capital",
        "docs": "/docs",
        "api": "/api/v1/health",
    }
