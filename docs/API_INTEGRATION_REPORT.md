# API Integration Feasibility & Capability Report

**Verification Date:** 2026-12-28  
**Platform:** Elvaris Arbitrage Terminal (Elvaris Capital)

| Platform | Category | FIU-IND Status | Public P2P API | Live Connected? | Notes & Blockers |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Binance P2P** | Global P2P | Registered (FIU-IND) | Undocumented public web route | **YES (HTTP 200 Live)** | Official SAPI only exposes order history; terminal uses read-only public C2C search (`POST /bapi/c2c/v2/friendly/c2c/adv/search`) with conservative polling. |
| **Bybit P2P** | Global P2P | Registered (FIU-IND) | Undocumented public web route | **YES (HTTP 200 Live)** | Official V5 P2P Open API requires Advertiser approval + signed keys. Terminal uses read-only public OTC list (`POST /fiat/otc/item/online`). |
| **CoinDCX** | Indian Exchange | Registered (FIU-IND) | Official Spot REST | **YES (HTTP 200 Live)** | Official public `GET /exchange/ticker` for USDT/INR and spot markets. No P2P marketplace. |
| **RedotPay P2P** | Global P2P | Not verified | None | Manual Import | `RedotPay Connect` OpenAPI is merchant checkout only (USD T+1), not a P2P order book API. |
| **Bitget P2P** | Global P2P | Verify status | Official Auth Only | Auth Required / Manual | Official P2P API requires verified merchant API key + passphrase (10 req/s). |
| **KuCoin P2P** | Global P2P | Registered (FIU-IND) | Merchant Only | Auth Required / Manual | Public spot API exists; P2P ad book requires merchant authorization. |
| **OKX P2P** | Global P2P | Verify status | Merchant Only | Auth Required / Manual | OKX P2P API suite restricted to verified merchants. |
| **MEXC P2P** | Global P2P | Verify status | Official Auth Only | Auth Required / Manual | MEXC P2P Open API requires verified merchant credentials. |
| **Gate.io P2P** | Global P2P | Verify status | Official Auth Only | Auth Required / Manual | Gate.io P2P API v4 requires verified merchant authorization. |
| **HTX P2P** | Global P2P | Not verified | None | Manual Import | Session cookies or merchant auth required. |
| **BingX / CoinEx** | Global P2P | Not verified | None | Manual Import | No open public INR P2P API. |
| **ZebPay / CoinSwitch / Mudrex / Giottus** | Indian Exchange | Registered (FIU-IND) | None / Auth Only | Manual Import | Verify crypto withdrawal availability before routing arbitrage. |

## Security & Compliance Note

- No CAPTCHA, geo-restriction, rate-limit, or authentication bypasses are used.
- API keys (when voluntarily added for read-only balance/merchant access) are encrypted locally with Fernet using an auto-generated local key stored outside Git (`data/.local_key`).
- All logs automatically redact secret-like tokens.
