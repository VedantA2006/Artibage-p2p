# ELVARIS ARBITRAGE TERMINAL

**Company:** Elvaris Capital  
**Platform:** Locally hosted cryptocurrency P2P & spot arbitrage intelligence terminal (USDT/INR)  
**Mode:** Read-only monitoring, analytics, and decision-support (no automatic live execution)

## Quick Start (Windows 10 / 11)

1. Run **`INSTALL.bat`** once to verify Python/Node, create the virtual environment, install dependencies, and build the frontend.
2. Run **`START.bat`** to start the FastAPI backend (`http://127.0.0.1:8000`), market data worker, and Next.js dashboard (`http://localhost:3000`).
3. Keep the computer awake for continuous background monitoring (even if the browser tab is closed).
4. Run **`STOP.bat`** to shut down both services cleanly.
5. Run **`BACKUP.bat`** to back up `data/elvaris.db` to `data/backups/` without exposing `.env` secrets.

## Architecture

- **Backend:** Python 3.11+, FastAPI, Uvicorn, SQLAlchemy (SQLite WAL mode), APScheduler, HTTPX, Decimal exact arithmetic, Cryptography (Fernet).
- **Frontend:** Next.js 15, React 19, TypeScript, Tailwind CSS, Recharts, Lucide Icons.
- **API Docs:** `http://127.0.0.1:8000/docs`

## Live Verified Data Sources

| Exchange | Market | Status | Endpoint Type |
| :--- | :--- | :--- | :--- |
| Binance P2P | USDT/INR P2P | **Connected (Live)** | Public web search endpoint |
| Bybit P2P | USDT/INR P2P | **Connected (Live)** | Public OTC item list endpoint |
| CoinDCX | USDT/INR + Spot | **Connected (Live)** | Official public REST ticker |
| RedotPay P2P | — | Manual Import Only | No public P2P API |
| Bitget / KuCoin / OKX / MEXC / Gate.io | P2P | Auth Required / Manual Import | Official APIs require merchant approval |
| HTX / BingX / CoinEx / ZebPay / CoinSwitch / Mudrex / Giottus | P2P / Spot | Manual Import Only | No unauthenticated public P2P API |

See `docs/API_INTEGRATION_REPORT.md` for full details and compliance notes.

## Running Automated Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

All 10 mandatory financial calculation tests cover: minimum order rejection, valid minimum purchase, cross-exchange transfer, separate TDS accounting (no double-counting), incompatible order limits, incompatible blockchain rejection, stale quote exclusion, transfer delay price drop, duplicate liquidity prevention, and negative profit handling.

## Disclaimer

This software provides market data analytics and tax estimates for informational decision-support only. It does **not** guarantee profit, facilitate automated trading, or replace advice from a qualified Chartered Accountant under India's Income Tax Act (Sections 115BBH & 194S).
