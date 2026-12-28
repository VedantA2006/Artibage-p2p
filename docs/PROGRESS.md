# Elvaris Arbitrage Terminal — Development Progress

## Completed
- [x] Monorepo scaffold (`backend/`, `frontend/`, `data/`, `logs/`, `docs/`).
- [x] Live endpoint verification for Binance P2P, Bybit P2P, and CoinDCX Spot (all HTTP 200).
- [x] SQLite (WAL mode) schema with 15+ normalized tables (`entities.py`).
- [x] Security module: Fernet local secret encryption, key masking, log redaction.
- [x] Verified API Integration Registry (16 platforms) + editable USDT Network Fee matrix.
- [x] Asynchronous Market Data Collector with APScheduler background polling.
- [x] Python `Decimal` profitability engine, Indian VDA tax/TDS engine (Sections 115BBH & 194S), and network compatibility optimizer.
- [x] Backtesting helpers preventing look-ahead bias and duplicate liquidity reuse.
- [x] Full FastAPI REST API (`http://127.0.0.1:8000/docs`).
- [x] Next.js 15 dark institutional dashboard with 16 navigation views, expandable opportunity cards, live filters, manual quote import modal, Recharts historical analytics, and theme toggle.
- [x] Windows scripts: `INSTALL.bat`, `START.bat`, `STOP.bat`, `BACKUP.bat`.
- [x] All 10 mandatory financial calculation tests passing via `pytest`.

## External Blockers (Honest Status)
- **RedotPay, HTX, BingX, CoinEx**: No public P2P API available; supported via manual quote import.
- **Bitget, KuCoin, OKX, MEXC, Gate.io**: Official P2P APIs require verified merchant credentials; supported via manual quote import until merchant API keys are provided.
- **Live Withdrawal Fees**: Exchange withdrawal fee endpoints require authenticated API keys; default matrix is marked `ESTIMATED` (`manual_estimate`) and is editable in the UI.
