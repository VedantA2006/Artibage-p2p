"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  Coins,
  ExternalLink,
  Landmark,
  LayoutDashboard,
  Link2,
  Moon,
  Network,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
} from "lucide-react";
import { apiFetch, fmtAge, fmtINR, fmtIST, fmtNum } from "@/lib/api";
import ProfitCalculatorView from "@/components/ProfitCalculatorView";
import {
  AlertsView,
  AnalyticsView,
  Badge,
  BankingView,
  ExchangesView,
  JournalView,
  LogsView,
  MerchantsView,
  NetworksView,
  PortfolioView,
  TaxView,
} from "@/components/OpsViews";

const NAV_ITEMS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "p2p", label: "P2P Markets", icon: ArrowRightLeft },
  { id: "spot", label: "Spot Markets", icon: Coins },
  { id: "arbitrage", label: "Arbitrage Scanner", icon: Activity },
  { id: "networks", label: "Network Fees", icon: Network },
  { id: "merchants", label: "Merchant Intelligence", icon: Users },
  { id: "portfolio", label: "Portfolio", icon: Wallet },
  { id: "calculator", label: "Profit Calculator", icon: Calculator },
  { id: "analytics", label: "Historical Analytics", icon: BarChart3 },
  { id: "journal", label: "Trade Journal", icon: BookOpen },
  { id: "banking", label: "Bank Transactions", icon: Landmark },
  { id: "tax", label: "Tax and TDS", icon: ShieldCheck },
  { id: "alerts", label: "Alerts", icon: Bell },
  { id: "exchanges", label: "API Connections", icon: Link2 },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "logs", label: "System Logs", icon: ScrollText },
];

export default function TerminalPage() {
  const [tab, setTab] = useState("overview");
  const [dark, setDark] = useState(true);
  const [capital, setCapital] = useState(100000);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [expandedOpp, setExpandedOpp] = useState<string | null>(null);

  // Filters for P2P table
  const [p2pDir, setP2pDir] = useState("BUY");
  const [p2pExchange, setP2pExchange] = useState("all");
  const [p2pPayment, setP2pPayment] = useState("all");
  const [p2pVerified, setP2pVerified] = useState(true);
  const [p2pSort, setP2pSort] = useState("price_asc");

  // Arbitrage filters
  const [rankMode, setRankMode] = useState("score");
  const [allowSameEx, setAllowSameEx] = useState(true);

  // Data state
  const [overview, setOverview] = useState<any>(null);
  const [p2pAds, setP2pAds] = useState<any[]>([]);
  const [spotTickers, setSpotTickers] = useState<any[]>([]);
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [networks, setNetworks] = useState<any[]>([]);
  const [merchants, setMerchants] = useState<any[]>([]);
  const [portfolio, setPortfolio] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [journal, setJournal] = useState<any[]>([]);
  const [banking, setBanking] = useState<any>(null);
  const [tax, setTax] = useState<any>(null);
  const [alerts, setAlerts] = useState<any>(null);
  const [exchanges, setExchanges] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    exchange_code: "redotpay",
    direction: "BUY",
    price: 99.5,
    available_qty: 2000,
    min_order_fiat: 5000,
    max_order_fiat: 200000,
    merchant_name: "Manual Quote",
  });

  const loadCore = useCallback(async () => {
    try {
      setError("");
      const [ov, ads, sp, ar, ex] = await Promise.all([
        apiFetch(`/overview?capital_inr=${capital}&verified_only=${p2pVerified}`),
        apiFetch(
          `/p2p/ads?direction=${p2pDir}&exchange=${p2pExchange}&payment=${p2pPayment}&verified_only=${p2pVerified}&sort=${p2pSort}`
        ),
        apiFetch("/spot/tickers"),
        apiFetch(
          `/arbitrage/scan?capital_inr=${capital}&rank_mode=${rankMode}&allow_same_exchange=${allowSameEx}&verified_only=${p2pVerified}`
        ),
        apiFetch("/exchanges"),
      ]);
      setOverview(ov);
      setP2pAds(ads.items || []);
      setSpotTickers(sp.items || []);
      setOpportunities(ar.items || []);
      setExchanges(ex.items || []);
    } catch (e: any) {
      setError(e.message || "Backend unreachable on http://127.0.0.1:8000");
    }
  }, [capital, p2pDir, p2pExchange, p2pPayment, p2pVerified, p2pSort, rankMode, allowSameEx]);

  const loadTabData = useCallback(async (activeTab: string) => {
    try {
      if (activeTab === "networks") {
        const d = await apiFetch("/networks");
        setNetworks(d.items || []);
      } else if (activeTab === "merchants") {
        const d = await apiFetch("/merchants");
        setMerchants(d.items || []);
      } else if (activeTab === "portfolio") {
        const d = await apiFetch("/portfolio");
        setPortfolio(d);
      } else if (activeTab === "analytics") {
        const d = await apiFetch("/analytics/history?hours=24");
        setHistory(d);
      } else if (activeTab === "journal") {
        const d = await apiFetch("/journal");
        setJournal(d.items || []);
      } else if (activeTab === "banking") {
        const d = await apiFetch("/banking");
        setBanking(d);
      } else if (activeTab === "tax") {
        const d = await apiFetch("/tax/summary");
        setTax(d);
      } else if (activeTab === "alerts") {
        const d = await apiFetch("/alerts");
        setAlerts(d);
      } else if (activeTab === "logs") {
        const d = await apiFetch("/logs?limit=150");
        setLogs(d.items || []);
      }
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    loadCore();
    const timer = setInterval(loadCore, 15000);
    return () => clearInterval(timer);
  }, [loadCore]);

  useEffect(() => {
    loadTabData(tab);
  }, [tab, loadTabData]);

  const triggerManualRefresh = async () => {
    setRefreshing(true);
    try {
      await apiFetch("/collector/refresh", { method: "POST" });
      await loadCore();
      await loadTabData(tab);
    } finally {
      setRefreshing(false);
    }
  };

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.body.classList.toggle("light-theme", !next);
  };

  const submitManualQuote = async () => {
    await apiFetch("/p2p/manual-quote", {
      method: "POST",
      body: JSON.stringify(manualForm),
    });
    setManualOpen(false);
    loadCore();
  };

  const clsTone = (cls: string) => {
    if (cls === "potentially_executable") return "green";
    if (cls === "requires_manual_verification") return "amber";
    if (cls === "unprofitable" || cls === "ineligible") return "red";
    if (cls === "stale") return "gray";
    return "blue";
  };

  return (
    <div className="min-h-screen flex bg-terminal-bg text-gray-100">
      {/* Sidebar */}
      <aside className="w-56 shrink-0 bg-terminal-panel border-r border-terminal-border hidden md:flex flex-col">
        <div className="px-4 py-4 border-b border-terminal-border">
          <div className="text-[10px] tracking-[0.22em] text-blue-400 font-semibold uppercase">
            Elvaris Capital
          </div>
          <div className="text-sm font-bold tracking-tight text-white mt-0.5">
            ELVARIS TERMINAL
          </div>
          <div className="text-[10px] text-gray-400 mt-1 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-terminal-green inline-block" />
            Local Live Engine
          </div>
        </div>
        <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-xs font-medium transition ${
                  active
                    ? "bg-terminal-accent/20 text-blue-300 border border-blue-500/40"
                    : "text-gray-400 hover:bg-white/5 hover:text-gray-200 border border-transparent"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-terminal-border text-[10px] text-gray-500">
          Read-only decision support. Zero auto-execution.
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 border-b border-terminal-border bg-terminal-panel/90 backdrop-blur px-4 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-sm font-semibold uppercase tracking-wide truncate">
              {NAV_ITEMS.find((n) => n.id === tab)?.label}
            </h1>
            {overview && (
              <Badge
                label={`${overview.connected_exchanges_count}/${overview.total_exchanges_count} connected`}
                tone={overview.connected_exchanges_count >= 2 ? "green" : "amber"}
              />
            )}
            <span className="text-[11px] text-gray-400 hidden lg:inline tabular-nums">
              Last Sync (IST): {fmtIST(overview?.last_cycle_at)}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs bg-terminal-card border border-terminal-border rounded px-2 py-1 cursor-pointer hidden sm:flex" title="Matches Binance/Bybit default UI (Only show verified merchant ads)">
              <input
                type="checkbox"
                checked={p2pVerified}
                onChange={(e) => setP2pVerified(e.target.checked)}
              />
              <span className={p2pVerified ? "text-emerald-300" : "text-gray-400"}>Verified Only</span>
            </label>
            <div className="flex items-center gap-1.5 text-xs bg-terminal-card border border-terminal-border rounded px-2 py-1">
              <span className="text-gray-400">Capital:</span>
              <input
                type="number"
                value={capital}
                onChange={(e) => setCapital(Math.max(1000, Number(e.target.value)))}
                className="w-24 bg-transparent text-gray-100 tabular-nums focus:outline-none text-xs"
              />
            </div>
            <button
              onClick={() => setManualOpen(true)}
              className="px-2.5 py-1.5 rounded text-xs bg-terminal-card border border-terminal-border hover:border-blue-500 text-gray-200 hidden sm:inline"
            >
              + Manual Quote
            </button>
            <button
              onClick={triggerManualRefresh}
              disabled={refreshing}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs bg-terminal-accent hover:bg-blue-600 text-white font-medium transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Refresh Live
            </button>
            <button
              onClick={toggleTheme}
              className="p-1.5 rounded bg-terminal-card border border-terminal-border text-gray-300 hover:border-blue-500"
              title="Toggle theme"
            >
              {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 space-y-4 overflow-x-hidden">
          {error && (
            <div className="p-3 rounded bg-red-500/15 border border-red-500/40 text-red-200 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error} — Ensure backend is running via START.bat or uvicorn on port 8000.
            </div>
          )}

          {/* OVERVIEW */}
          {tab === "overview" && overview && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-3">
                <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
                  <div className="text-[10px] uppercase text-gray-400">Cheapest Buy USDT</div>
                  <div className="text-lg font-bold tabular-nums text-terminal-green mt-1">
                    {fmtINR(overview.cheapest_buy?.price)}
                  </div>
                  <div className="text-[10px] text-gray-400 truncate mt-0.5">
                    {overview.cheapest_buy?.exchange?.toUpperCase()} · {overview.cheapest_buy?.merchant}
                  </div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
                  <div className="text-[10px] uppercase text-gray-400">Highest Sell USDT</div>
                  <div className="text-lg font-bold tabular-nums text-blue-300 mt-1">
                    {fmtINR(overview.highest_sell?.price)}
                  </div>
                  <div className="text-[10px] text-gray-400 truncate mt-0.5">
                    {overview.highest_sell?.exchange?.toUpperCase()} · {overview.highest_sell?.merchant}
                  </div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
                  <div className="text-[10px] uppercase text-gray-400">CoinDCX Spot Ref</div>
                  <div className="text-lg font-bold tabular-nums text-gray-100 mt-1">
                    {fmtINR(overview.coindcx_usdtinr?.last_price)}
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5">
                    Bid {fmtINR(overview.coindcx_usdtinr?.bid)} · Ask {fmtINR(overview.coindcx_usdtinr?.ask)}
                  </div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
                  <div className="text-[10px] uppercase text-gray-400">Best Est. Profit</div>
                  <div
                    className={`text-lg font-bold tabular-nums mt-1 ${
                      Number(overview.best_opportunity?.after_tax_profit_inr || 0) >= 0
                        ? "text-terminal-green"
                        : "text-terminal-red"
                    }`}
                  >
                    {fmtINR(overview.best_opportunity?.after_tax_profit_inr)}
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5">
                    ROI: {overview.best_opportunity?.net_roi_pct ?? "0"}% after tax
                  </div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
                  <div className="text-[10px] uppercase text-gray-400">Active Opps</div>
                  <div className="text-lg font-bold tabular-nums text-gray-100 mt-1">
                    {overview.active_opportunities_count}
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5">
                    Stale sources: {overview.stale_connections_count}
                  </div>
                </div>
                <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
                  <div className="text-[10px] uppercase text-gray-400">Live Liquidity</div>
                  <div className="text-lg font-bold tabular-nums text-gray-100 mt-1">
                    {fmtNum(overview.total_available_liquidity_usdt, 0)}
                  </div>
                  <div className="text-[10px] text-gray-400 mt-0.5">USDT across live books</div>
                </div>
              </div>

              {/* Monthly Target Bar */}
              <div className="bg-terminal-card border border-terminal-border rounded-lg p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <span className="text-gray-400 uppercase text-[10px] block">Monthly Realised After-Tax Target Progress</span>
                  <span className="font-semibold tabular-nums text-sm">
                    {fmtINR(overview.monthly_realised_profit_inr)} / {fmtINR(overview.monthly_target_inr, 0)} ({overview.monthly_target_progress_pct}%)
                  </span>
                </div>
                <div className="flex-1 max-w-md bg-terminal-panel h-2.5 rounded-full overflow-hidden border border-terminal-border">
                  <div
                    className="h-full bg-terminal-green transition-all"
                    style={{ width: `${Math.min(100, Math.max(0, overview.monthly_target_progress_pct))}%` }}
                  />
                </div>
                <div className="text-right tabular-nums text-[11px] text-gray-400">
                  Daily: {fmtINR(overview.daily_realised_profit_inr)} · Fees: {fmtINR(overview.total_fees_paid_inr)} · TDS: {fmtINR(overview.tds_withheld_inr)}
                </div>
              </div>

              {/* Top Opportunities */}
              <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wide">
                    Live Detected Arbitrage Opportunities (Capital: {fmtINR(capital, 0)})
                  </h2>
                  <button
                    onClick={() => setTab("arbitrage")}
                    className="text-xs text-blue-400 hover:underline"
                  >
                    Open Full Scanner →
                  </button>
                </div>
                <div className="space-y-2">
                  {(overview.top_opportunities || []).slice(0, 5).map((opp: any, idx: number) => {
                    const key = `${opp.buy_adv_id}-${opp.sell_adv_id}-${idx}`;
                    const open = expandedOpp === key;
                    return (
                      <div key={key} className="bg-terminal-panel border border-terminal-border rounded-lg p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="font-bold uppercase text-emerald-300">{opp.buy_exchange}</span>
                            <span className="text-gray-500">→</span>
                            <span className="font-bold uppercase text-blue-300">{opp.sell_exchange}</span>
                            <Badge label={opp.classification.replaceAll("_", " ")} tone={clsTone(opp.classification)} />
                            <Badge label={opp.network} tone="gray" />
                          </div>
                          <div className="flex items-center gap-4 tabular-nums">
                            <span>Buy {fmtINR(opp.buy_price)}</span>
                            <span>Sell {fmtINR(opp.sell_price)}</span>
                            <span className={Number(opp.after_tax_profit_inr) >= 0 ? "text-terminal-green font-bold" : "text-terminal-red font-bold"}>
                              {fmtINR(opp.after_tax_profit_inr)} ({opp.net_roi_pct}%)
                            </span>
                            <button onClick={() => setExpandedOpp(open ? null : key)} className="text-gray-400 hover:text-white">
                              {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                        {open && (
                          <div className="mt-3 pt-3 border-t border-terminal-border grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px] tabular-nums">
                            <div><span className="text-gray-400 block">Buy Merchant</span>{opp.buy_merchant} ({opp.buy_completion_rate}%)</div>
                            <div><span className="text-gray-400 block">Sell Merchant</span>{opp.sell_merchant} ({opp.sell_completion_rate}%)</div>
                            <div><span className="text-gray-400 block">USDT Purchased</span>{fmtNum(opp.usdt_purchased, 4)} USDT</div>
                            <div><span className="text-gray-400 block">Transfer Fee</span>{opp.withdrawal_fee_usdt} USDT ({opp.fee_source})</div>
                            <div><span className="text-gray-400 block">Economic Profit (Pre-Tax)</span>{fmtINR(opp.economic_profit_inr)}</div>
                            <div><span className="text-gray-400 block">Est. Tax (115BBH)</span>{fmtINR(opp.estimated_tax_inr)}</div>
                            <div><span className="text-gray-400 block">TDS Withheld (194S)</span>{fmtINR(opp.tds_withheld_inr)}</div>
                            <div><span className="text-gray-400 block">Quote Age</span>{fmtAge(opp.data_age_seconds)}</div>
                            <div className="col-span-2 md:col-span-4 flex flex-wrap gap-2 pt-1">
                              {opp.buy_adv_url && (
                                <a href={opp.buy_adv_url} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex items-center gap-1">
                                  Open Buy Ad <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {opp.sell_adv_url && (
                                <a href={opp.sell_adv_url} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded bg-blue-500/15 border border-blue-500/40 text-blue-300 flex items-center gap-1">
                                  Open Sell Ad <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                              {opp.reasons?.length > 0 && (
                                <span className="text-amber-300 self-center">Note: {opp.reasons.join(" · ")}</span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {(!overview.top_opportunities || overview.top_opportunities.length === 0) && (
                    <p className="text-xs text-gray-400">Waiting for live market data or adjust capital/filters.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* P2P MARKETS */}
          {tab === "p2p" && (
            <div className="bg-terminal-card border border-terminal-border rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button onClick={() => { setP2pDir("BUY"); setP2pSort("price_asc"); }} className={`px-3 py-1.5 rounded font-medium ${p2pDir === "BUY" ? "bg-terminal-green text-black" : "bg-terminal-panel border border-terminal-border"}`}>Buy USDT</button>
                <button onClick={() => { setP2pDir("SELL"); setP2pSort("price_desc"); }} className={`px-3 py-1.5 rounded font-medium ${p2pDir === "SELL" ? "bg-terminal-accent text-white" : "bg-terminal-panel border border-terminal-border"}`}>Sell USDT</button>
                <select value={p2pExchange} onChange={(e) => setP2pExchange(e.target.value)} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
                  <option value="all">All Connected</option>
                  <option value="binance">Binance P2P</option>
                  <option value="bybit">Bybit P2P</option>
                  <option value="redotpay">RedotPay (Manual)</option>
                </select>
                <select value={p2pPayment} onChange={(e) => setP2pPayment(e.target.value)} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
                  <option value="all">All Payments</option>
                  <option value="UPI">UPI</option>
                  <option value="IMPS">IMPS</option>
                  <option value="Bank">Bank Transfer</option>
                  <option value="NEFT">NEFT</option>
                </select>
                <label className="flex items-center gap-1.5 text-gray-300 px-2">
                  <input type="checkbox" checked={p2pVerified} onChange={(e) => setP2pVerified(e.target.checked)} />
                  Verified only
                </label>
                <span className="ml-auto text-gray-400">{p2pAds.length} advertisements</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left tabular-nums">
                  <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
                    <tr>
                      <th className="py-2 px-2">Exchange</th>
                      <th className="py-2 px-2">Merchant</th>
                      <th className="py-2 px-2">Price</th>
                      <th className="py-2 px-2">Available USDT</th>
                      <th className="py-2 px-2">Min Order</th>
                      <th className="py-2 px-2">Max Order</th>
                      <th className="py-2 px-2">Payment</th>
                      <th className="py-2 px-2">Comp. Rate</th>
                      <th className="py-2 px-2">Orders</th>
                      <th className="py-2 px-2">Age</th>
                      <th className="py-2 px-2">Open</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p2pAds.map((a) => (
                      <tr key={a.id} className="border-b border-terminal-border/40 hover:bg-white/5">
                        <td className="py-2 px-2 uppercase font-semibold">
                          {a.exchange_code}{" "}
                          <Badge label={a.data_source} tone={a.data_source === "live" ? "green" : a.data_source === "manual" ? "amber" : "red"} />
                        </td>
                        <td className="py-2 px-2">{a.merchant_name} {a.is_verified_merchant && <span className="text-emerald-400">✓</span>}</td>
                        <td className={`py-2 px-2 font-bold ${p2pDir === "BUY" ? "text-terminal-green" : "text-blue-300"}`}>{fmtINR(a.price)}</td>
                        <td className="py-2 px-2">{fmtNum(a.available_qty)}</td>
                        <td className="py-2 px-2">{fmtINR(a.min_order_fiat, 0)}</td>
                        <td className="py-2 px-2">{fmtINR(a.max_order_fiat, 0)}</td>
                        <td className="py-2 px-2 max-w-[180px] truncate text-gray-300">{(a.payment_methods || []).join(", ")}</td>
                        <td className="py-2 px-2">{a.completion_rate}%</td>
                        <td className="py-2 px-2">{a.completed_orders}</td>
                        <td className="py-2 px-2 text-gray-400">{fmtAge(a.data_age_seconds)}</td>
                        <td className="py-2 px-2">
                          {a.adv_url && (
                            <a href={a.adv_url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline inline-flex items-center gap-1">
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SPOT MARKETS */}
          {tab === "spot" && (
            <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
              <h2 className="text-sm font-semibold uppercase mb-3">Live Spot Markets (CoinDCX Public API)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left tabular-nums">
                  <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
                    <tr>
                      <th className="py-2 px-2">Exchange</th>
                      <th className="py-2 px-2">Symbol</th>
                      <th className="py-2 px-2">Bid</th>
                      <th className="py-2 px-2">Ask</th>
                      <th className="py-2 px-2">Last</th>
                      <th className="py-2 px-2">24h High / Low</th>
                      <th className="py-2 px-2">24h %</th>
                      <th className="py-2 px-2">Age</th>
                    </tr>
                  </thead>
                  <tbody>
                    {spotTickers.map((t) => (
                      <tr key={`${t.exchange_code}-${t.symbol}`} className="border-b border-terminal-border/40 hover:bg-white/5">
                        <td className="py-2 px-2 uppercase font-medium">{t.exchange_code}</td>
                        <td className="py-2 px-2 font-semibold text-blue-300">{t.symbol}</td>
                        <td className="py-2 px-2">{fmtNum(t.bid)}</td>
                        <td className="py-2 px-2">{fmtNum(t.ask)}</td>
                        <td className="py-2 px-2 font-bold">{fmtNum(t.last_price)}</td>
                        <td className="py-2 px-2 text-gray-400">{fmtNum(t.high_24h)} / {fmtNum(t.low_24h)}</td>
                        <td className={`py-2 px-2 ${Number(t.change_24h_pct) >= 0 ? "text-terminal-green" : "text-terminal-red"}`}>{t.change_24h_pct}%</td>
                        <td className="py-2 px-2 text-gray-400">{fmtAge(t.data_age_seconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ARBITRAGE SCANNER */}
          {tab === "arbitrage" && (
            <div className="bg-terminal-card border border-terminal-border rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <h2 className="text-sm font-semibold uppercase">Arbitrage Scanner ({opportunities.length})</h2>
                <select value={rankMode} onChange={(e) => setRankMode(e.target.value)} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1">
                  <option value="score">Rank: Composite Score</option>
                  <option value="profit">Rank: Highest Profit</option>
                  <option value="roi">Rank: Highest ROI %</option>
                  <option value="lowest_cost">Rank: Lowest Charges</option>
                  <option value="fastest">Rank: Fastest Settlement</option>
                </select>
                <label className="flex items-center gap-1.5 text-gray-300">
                  <input type="checkbox" checked={allowSameEx} onChange={(e) => setAllowSameEx(e.target.checked)} />
                  Include same-exchange P2P
                </label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left tabular-nums">
                  <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
                    <tr>
                      <th className="py-2 px-2">Route</th>
                      <th className="py-2 px-2">Status</th>
                      <th className="py-2 px-2">Buy</th>
                      <th className="py-2 px-2">Sell</th>
                      <th className="py-2 px-2">Net</th>
                      <th className="py-2 px-2">Econ Profit</th>
                      <th className="py-2 px-2">Est Tax</th>
                      <th className="py-2 px-2">After-Tax</th>
                      <th className="py-2 px-2">ROI</th>
                      <th className="py-2 px-2">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opportunities.map((o, i) => (
                      <tr key={i} className="border-b border-terminal-border/40 hover:bg-white/5">
                        <td className="py-2 px-2 font-semibold uppercase">{o.buy_exchange} → {o.sell_exchange}</td>
                        <td className="py-2 px-2"><Badge label={o.classification.replaceAll("_", " ")} tone={clsTone(o.classification)} /></td>
                        <td className="py-2 px-2">{fmtINR(o.buy_price)}</td>
                        <td className="py-2 px-2">{fmtINR(o.sell_price)}</td>
                        <td className="py-2 px-2 text-blue-300">{o.network}</td>
                        <td className="py-2 px-2">{fmtINR(o.economic_profit_inr)}</td>
                        <td className="py-2 px-2 text-amber-300">{fmtINR(o.estimated_tax_inr)}</td>
                        <td className={`py-2 px-2 font-bold ${Number(o.after_tax_profit_inr) >= 0 ? "text-terminal-green" : "text-terminal-red"}`}>{fmtINR(o.after_tax_profit_inr)}</td>
                        <td className="py-2 px-2">{o.net_roi_pct}%</td>
                        <td className="py-2 px-2 text-gray-300">{o.score}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "networks" && <NetworksView networks={networks} onReload={() => loadTabData("networks")} />}
          {tab === "merchants" && <MerchantsView merchants={merchants} />}
          {tab === "portfolio" && <PortfolioView portfolio={portfolio} onReload={() => loadTabData("portfolio")} />}
          {tab === "calculator" && (
            <ProfitCalculatorView
              defaultBuy={Number(overview?.cheapest_buy?.price || 99.73)}
              defaultSell={Number(overview?.highest_sell?.price || 104.0)}
            />
          )}
          {tab === "analytics" && <AnalyticsView history={history} />}
          {tab === "journal" && <JournalView journal={journal} onReload={() => loadTabData("journal")} />}
          {tab === "banking" && <BankingView banking={banking} onReload={() => loadTabData("banking")} />}
          {tab === "tax" && <TaxView tax={tax} />}
          {tab === "alerts" && <AlertsView alerts={alerts} onReload={() => loadTabData("alerts")} />}
          {tab === "exchanges" && <ExchangesView exchanges={exchanges} />}
          {tab === "logs" && <LogsView logs={logs} />}
          {tab === "settings" && (
            <div className="bg-terminal-card border border-terminal-border rounded-lg p-4 text-xs space-y-2">
              <h2 className="text-sm font-semibold uppercase">Terminal Settings</h2>
              <p className="text-gray-400">Backend API: <span className="font-mono text-gray-200">http://127.0.0.1:8000</span></p>
              <p className="text-gray-400">Interactive API Docs: <a href="http://127.0.0.1:8000/docs" target="_blank" rel="noreferrer" className="text-blue-400 hover:underline">http://127.0.0.1:8000/docs</a></p>
              <p className="text-gray-400">Database: Local SQLite with WAL mode (<span className="font-mono">data/elvaris.db</span>)</p>
              <p className="text-gray-400">Security: Localhost-only binding, Fernet-encrypted API credentials, secret redaction in logs.</p>
            </div>
          )}
        </main>
      </div>

      {/* Manual Quote Modal */}
      {manualOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-terminal-card border border-terminal-border rounded-lg p-5 w-full max-w-md space-y-3 text-xs">
            <h3 className="text-sm font-semibold uppercase">Import Manual P2P Quote</h3>
            <p className="text-gray-400">For platforms without public P2P APIs (RedotPay, Bitget, OKX, KuCoin, HTX, etc.).</p>
            <div className="grid grid-cols-2 gap-2">
              <select value={manualForm.exchange_code} onChange={(e) => setManualForm({ ...manualForm, exchange_code: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
                {["redotpay", "bitget", "kucoin", "okx", "htx", "mexc", "gateio", "bingx", "coinex"].map((c) => (
                  <option key={c} value={c}>{c.toUpperCase()}</option>
                ))}
              </select>
              <select value={manualForm.direction} onChange={(e) => setManualForm({ ...manualForm, direction: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
                <option value="BUY">User BUY USDT</option>
                <option value="SELL">User SELL USDT</option>
              </select>
              <input type="number" step="any" value={manualForm.price} onChange={(e) => setManualForm({ ...manualForm, price: Number(e.target.value) })} placeholder="Price INR" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
              <input type="number" step="any" value={manualForm.available_qty} onChange={(e) => setManualForm({ ...manualForm, available_qty: Number(e.target.value) })} placeholder="USDT Qty" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
              <input type="number" value={manualForm.min_order_fiat} onChange={(e) => setManualForm({ ...manualForm, min_order_fiat: Number(e.target.value) })} placeholder="Min INR" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
              <input type="number" value={manualForm.max_order_fiat} onChange={(e) => setManualForm({ ...manualForm, max_order_fiat: Number(e.target.value) })} placeholder="Max INR" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setManualOpen(false)} className="px-3 py-1.5 rounded bg-terminal-panel border border-terminal-border">Cancel</button>
              <button onClick={submitManualQuote} className="px-3 py-1.5 rounded bg-terminal-accent text-white font-medium">Save Manual Quote</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
