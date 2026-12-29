"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowRightLeft,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coins,
  CreditCard,
  ExternalLink,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  Link2,
  Lock,
  Menu,
  Moon,
  Network,
  Plus,
  RefreshCw,
  ScrollText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { apiFetch, fmtAge, fmtINR, fmtIST, fmtNum } from "@/lib/api";
import ProfitCalculatorView from "@/components/ProfitCalculatorView";
import {
  AlertsView,
  AnalyticsView,
  BankingView,
  ExchangesView,
  JournalView,
  LogsView,
  MerchantsView,
  NetworksView,
  PortfolioView,
  TaxView,
} from "@/components/OpsViews";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Select,
  cn,
} from "@/components/ui";

const NAV_GROUPS = [
  {
    label: "Markets & Execution",
    items: [
      { id: "overview", label: "Overview", short: "Overview", icon: LayoutDashboard },
      { id: "arbitrage", label: "Arbitrage Scanner", short: "Scanner", icon: Activity },
      { id: "p2p", label: "P2P Markets", short: "P2P", icon: ArrowRightLeft },
      { id: "spot", label: "Spot Markets", short: "Spot", icon: Coins },
      { id: "calculator", label: "Profit Calculator", short: "Calc", icon: Calculator },
    ],
  },
  {
    label: "Operations & Tax",
    items: [
      { id: "networks", label: "Network Fees", short: "Networks", icon: Network },
      { id: "merchants", label: "Merchant Intel", short: "Merchants", icon: Users },
      { id: "portfolio", label: "Portfolio", short: "Portfolio", icon: Wallet },
      { id: "analytics", label: "Historical Analytics", short: "Analytics", icon: BarChart3 },
      { id: "journal", label: "Trade Journal", short: "Journal", icon: BookOpen },
      { id: "banking", label: "Bank Reconciliation", short: "Banking", icon: Landmark },
      { id: "tax", label: "Tax & TDS", short: "Tax", icon: ShieldCheck },
    ],
  },
  {
    label: "System",
    items: [
      { id: "alerts", label: "Alerts", short: "Alerts", icon: Bell },
      { id: "exchanges", label: "API Connections", short: "APIs", icon: Link2 },
      { id: "settings", label: "Settings", short: "Settings", icon: Settings },
      { id: "logs", label: "System Logs", short: "Logs", icon: ScrollText },
    ],
  },
];

const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const AMOUNT_PRESETS = [
  { label: "₹1K", value: 1000 },
  { label: "₹5K", value: 5000 },
  { label: "₹10K", value: 10000 },
  { label: "₹25K", value: 25000 },
  { label: "₹50K", value: 50000 },
  { label: "₹1L", value: 100000 },
  { label: "₹2.5L", value: 250000 },
  { label: "₹5L", value: 500000 },
];

const PAYMENT_OPTIONS = [
  "UPI",
  "IMPS",
  "Bank Transfer",
  "PhonePe",
  "Google Pay",
  "Paytm",
  "Digital eRupee",
  "Cash Deposit to Bank",
];

type DealStatusFilter = "all" | "executable" | "review" | "ineligible";

export default function TerminalPage() {
  const [tab, setTab] = useState("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dark, setDark] = useState(true);

  // Primary Trade Filters (Amount + Payment Methods + Deal Executability)
  const [capitalInput, setCapitalInput] = useState("10000");
  const [capital, setCapital] = useState(10000);
  const [selectedPayments, setSelectedPayments] = useState<string[]>([]);
  const [dealFilter, setDealFilter] = useState<DealStatusFilter>("all");
  const [matchAmountInP2P, setMatchAmountInP2P] = useState(true);
  const [noConditionsOnly, setNoConditionsOnly] = useState(false);
  const [maxBtcInput, setMaxBtcInput] = useState("");
  const [maxBtc, setMaxBtc] = useState<number | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [expandedOpp, setExpandedOpp] = useState<string | null>(null);

  // P2P table filters
  const [p2pDir, setP2pDir] = useState<"BUY" | "SELL">("BUY");
  const [p2pExchange, setP2pExchange] = useState("all");
  const [p2pVerified, setP2pVerified] = useState(false);
  const [p2pSort, setP2pSort] = useState("price_asc");

  // Arbitrage scanner extra filters
  const [rankMode, setRankMode] = useState("score");
  const [allowSameEx, setAllowSameEx] = useState(true);
  const [verifiedOnlyArb, setVerifiedOnlyArb] = useState(false);
  const [minProfitInr, setMinProfitInr] = useState(0);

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
    payment_methods: ["UPI", "IMPS"],
  });

  // Persist & apply theme on <html>
  useEffect(() => {
    const saved = typeof window !== "undefined" ? localStorage.getItem("elvaris-theme") : null;
    const isDark = saved ? saved === "dark" : true;
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    if (typeof window !== "undefined") {
      localStorage.setItem("elvaris-theme", next ? "dark" : "light");
    }
  };

  // Debounce capital input updates so typing doesn't spam API
  useEffect(() => {
    const timer = setTimeout(() => {
      const parsed = Number(capitalInput);
      if (!Number.isNaN(parsed) && parsed >= 100) {
        setCapital(parsed);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [capitalInput]);

  // Debounce max BTC filter
  useEffect(() => {
    const trimmed = maxBtcInput.trim();
    if (trimmed === "") {
      setMaxBtc(null);
      return;
    }
    const timer = setTimeout(() => {
      const parsed = Number(trimmed);
      if (!Number.isNaN(parsed) && parsed >= 0) {
        setMaxBtc(parsed);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [maxBtcInput]);

  const paymentQuery = useMemo(
    () => (selectedPayments.length > 0 ? selectedPayments.join(",") : "all"),
    [selectedPayments]
  );

  const togglePayment = (method: string) => {
    setSelectedPayments((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method]
    );
  };

  const selectPresetAmount = (val: number) => {
    setCapitalInput(String(val));
    setCapital(val);
  };

  const loadCore = useCallback(async () => {
    try {
      setError("");
      const payParam = encodeURIComponent(paymentQuery);
      const amountParam = matchAmountInP2P ? `&inr_amount=${capital}` : "";
      const condParams =
        (noConditionsOnly ? "&no_conditions_only=true" : "") +
        (maxBtc !== null ? `&max_btc=${maxBtc}` : "");
      const [ov, ads, sp, ar, ex] = await Promise.all([
        apiFetch(`/overview?capital_inr=${capital}&payment=${payParam}${condParams}`),
        apiFetch(
          `/p2p/ads?direction=${p2pDir}&exchange=${p2pExchange}&payment=${payParam}${amountParam}${condParams}&verified_only=${p2pVerified}&sort=${p2pSort}`
        ),
        apiFetch("/spot/tickers"),
        apiFetch(
          `/arbitrage/scan?capital_inr=${capital}&payment=${payParam}${condParams}&min_profit_inr=${minProfitInr}&verified_only=${verifiedOnlyArb}&rank_mode=${rankMode}&allow_same_exchange=${allowSameEx}`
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
  }, [
    capital,
    paymentQuery,
    matchAmountInP2P,
    noConditionsOnly,
    maxBtc,
    p2pDir,
    p2pExchange,
    p2pVerified,
    p2pSort,
    rankMode,
    allowSameEx,
    verifiedOnlyArb,
    minProfitInr,
  ]);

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
    const timer = setInterval(loadCore, 5000);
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

  const submitManualQuote = async () => {
    await apiFetch("/p2p/manual-quote", {
      method: "POST",
      body: JSON.stringify(manualForm),
    });
    setManualOpen(false);
    loadCore();
  };

  const clsMeta = (cls: string): { label: string; tone: "green" | "amber" | "red" | "gray" | "blue" } => {
    if (cls === "potentially_executable") return { label: "Executable", tone: "green" };
    if (cls === "requires_manual_verification") return { label: "Manual Verify", tone: "amber" };
    if (cls === "advertised_spread_only") return { label: "Below Min Profit", tone: "blue" };
    if (cls === "unprofitable") return { label: "Unprofitable", tone: "red" };
    if (cls === "ineligible") return { label: "Ineligible", tone: "red" };
    if (cls === "stale") return { label: "Stale", tone: "gray" };
    return { label: cls.replaceAll("_", " "), tone: "gray" };
  };

  const filterDeals = useCallback(
    (list: any[]) => {
      if (dealFilter === "executable") {
        return list.filter((o) => o.classification === "potentially_executable");
      }
      if (dealFilter === "review") {
        return list.filter(
          (o) =>
            o.classification === "requires_manual_verification" ||
            o.classification === "advertised_spread_only"
        );
      }
      if (dealFilter === "ineligible") {
        return list.filter(
          (o) =>
            o.classification === "ineligible" ||
            o.classification === "unprofitable" ||
            o.classification === "stale"
        );
      }
      return list;
    },
    [dealFilter]
  );

  // Deal counts for overview & scanner
  const dealCounts = useMemo(() => {
    const base = opportunities;
    return {
      all: base.length,
      executable: base.filter((o) => o.classification === "potentially_executable").length,
      review: base.filter(
        (o) =>
          o.classification === "requires_manual_verification" ||
          o.classification === "advertised_spread_only"
      ).length,
      ineligible: base.filter(
        (o) =>
          o.classification === "ineligible" ||
          o.classification === "unprofitable" ||
          o.classification === "stale"
      ).length,
    };
  }, [opportunities]);

  const filteredOverviewDeals = useMemo(
    () => filterDeals(overview?.top_opportunities || []),
    [overview, filterDeals]
  );

  const filteredScannerDeals = useMemo(
    () => filterDeals(opportunities),
    [opportunities, filterDeals]
  );

  const showFilterBar = tab === "overview" || tab === "arbitrage" || tab === "p2p";
  const activeNav = ALL_NAV_ITEMS.find((n) => n.id === tab);

  const renderDealCard = (opp: any, idx: number, prefix: string) => {
    const key = `${prefix}-${opp.buy_adv_id}-${opp.sell_adv_id}-${idx}`;
    const open = expandedOpp === key;
    const meta = clsMeta(opp.classification);
    const profitPositive = Number(opp.after_tax_profit_inr) >= 0;

    return (
      <div
        key={key}
        className={cn(
          "rounded-xl border bg-card transition-all shadow-sm",
          opp.classification === "potentially_executable"
            ? "border-emerald-500/40 hover:border-emerald-500/70"
            : "border-border hover:border-foreground/25"
        )}
      >
        <div className="p-4 sm:p-5 space-y-3.5">
          {/* Deal Header Row */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 text-sm sm:text-base font-bold tracking-tight">
                <span className="uppercase text-emerald-700 dark:text-emerald-400">
                  {opp.buy_exchange}
                </span>
                <ArrowRight className="w-4 h-4 text-muted-foreground" />
                <span className="uppercase text-primary">{opp.sell_exchange}</span>
              </div>
              <Badge label={meta.label} tone={meta.tone} />
              <Badge label={opp.network} tone="secondary" />
              <span className="text-xs font-medium text-muted-foreground tabular-nums hidden sm:inline">
                Score {opp.score}
              </span>
            </div>

            <div className="flex items-center gap-3 ml-auto">
              <div className="text-right tabular-nums">
                <div
                  className={cn(
                    "text-lg sm:text-xl font-bold leading-none",
                    profitPositive
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400"
                  )}
                >
                  {profitPositive ? "+" : ""}
                  {fmtINR(opp.after_tax_profit_inr)}
                </div>
                <div className="text-xs font-medium text-muted-foreground mt-1">
                  Net ROI: <span className="text-foreground font-semibold">{opp.net_roi_pct}%</span>
                </div>
              </div>
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                onClick={() => setExpandedOpp(open ? null : key)}
                aria-label="Toggle deal details"
              >
                {open ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </Button>
            </div>
          </div>

          {/* 2-Step Transaction Flow: Step 1 Buy -> Step 2 Sell */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Step 1: BUY */}
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06] p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Step 1 · Buy USDT
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                    <span className="text-lg sm:text-xl font-bold text-foreground">
                      {fmtINR(opp.buy_price)}
                    </span>
                    <span className="text-xs text-muted-foreground">per USDT</span>
                  </div>
                </div>
                {opp.buy_adv_url && (
                  <a
                    href={opp.buy_adv_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400 transition-colors shrink-0"
                  >
                    Open Buy Ad <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">
                  {opp.buy_merchant}{" "}
                  <span className="text-muted-foreground font-normal tabular-nums">
                    ({opp.buy_completion_rate}% comp.)
                  </span>
                </span>
                <span className="text-muted-foreground tabular-nums">
                  Limit: <strong className="text-foreground font-medium">{fmtINR(opp.buy_min_fiat, 0)}–{fmtINR(opp.buy_max_fiat, 0)}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-xs text-muted-foreground font-medium">Pay via:</span>
                {(opp.buy_payment_methods || []).slice(0, 4).map((pm: string) => (
                  <Badge key={`b-${pm}`} label={pm} tone="outline" />
                ))}
                {(opp.buy_payment_methods || []).length > 4 && (
                  <span className="text-xs text-muted-foreground">
                    +{opp.buy_payment_methods.length - 4} more
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-xs text-muted-foreground font-medium">Conditions:</span>
                {opp.buy_restrictions?.has_conditions ? (
                  (opp.buy_restrictions.summary || []).map((c: string) => (
                    <Badge key={`bc-${c}`} label={`Restricted: ${c}`} tone="amber" />
                  ))
                ) : (
                  <Badge label="No Conditions" tone="green" />
                )}
              </div>
            </div>

            {/* Step 2: SELL */}
            <div className="rounded-lg border border-primary/25 bg-primary/[0.04] dark:bg-primary/[0.07] p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                    Step 2 · Sell USDT
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                    <span className="text-lg sm:text-xl font-bold text-foreground">
                      {fmtINR(opp.sell_price)}
                    </span>
                    <span className="text-xs text-muted-foreground">per USDT</span>
                  </div>
                </div>
                {opp.sell_adv_url && (
                  <a
                    href={opp.sell_adv_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors shrink-0"
                  >
                    Open Sell Ad <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-foreground">
                  {opp.sell_merchant}{" "}
                  <span className="text-muted-foreground font-normal tabular-nums">
                    ({opp.sell_completion_rate}% comp.)
                  </span>
                </span>
                <span className="text-muted-foreground tabular-nums">
                  Limit: <strong className="text-foreground font-medium">{fmtINR(opp.sell_min_fiat, 0)}–{fmtINR(opp.sell_max_fiat, 0)}</strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-xs text-muted-foreground font-medium">Receive via:</span>
                {(opp.sell_payment_methods || []).slice(0, 4).map((pm: string) => (
                  <Badge key={`s-${pm}`} label={pm} tone="outline" />
                ))}
                {(opp.sell_payment_methods || []).length > 4 && (
                  <span className="text-xs text-muted-foreground">
                    +{opp.sell_payment_methods.length - 4} more
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-xs text-muted-foreground font-medium">Conditions:</span>
                {opp.sell_restrictions?.has_conditions ? (
                  (opp.sell_restrictions.summary || []).map((c: string) => (
                    <Badge key={`sc-${c}`} label={`Restricted: ${c}`} tone="amber" />
                  ))
                ) : (
                  <Badge label="No Conditions" tone="green" />
                )}
              </div>
            </div>
          </div>

          {/* Transaction Economics Strip */}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-lg bg-muted/60 px-3 py-2 text-xs tabular-nums">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                <span className="text-muted-foreground">Qty: </span>
                <strong className="font-semibold text-foreground">{fmtNum(opp.usdt_purchased, 2)} USDT</strong>
              </span>
              <span>
                <span className="text-muted-foreground">Pre-Tax: </span>
                <strong className="font-semibold text-foreground">{fmtINR(opp.economic_profit_inr)}</strong>
              </span>
              <span>
                <span className="text-muted-foreground">Tax (115BBH): </span>
                <strong className="font-semibold text-amber-700 dark:text-amber-300">{fmtINR(opp.estimated_tax_inr)}</strong>
              </span>
              <span>
                <span className="text-muted-foreground">TDS Credit (194S): </span>
                <strong className="font-semibold text-blue-700 dark:text-blue-300">{fmtINR(opp.tds_withheld_inr)}</strong>
              </span>
            </div>
            <span className="text-muted-foreground">
              Settlement ~{opp.estimated_transfer_minutes}m · {fmtAge(opp.data_age_seconds)}
            </span>
          </div>

          {/* Reasons / Rejection Banner */}
          {opp.reasons?.length > 0 && (
            <div className="rounded-lg bg-amber-500/12 border border-amber-500/30 px-3 py-2 text-xs font-medium text-amber-900 dark:text-amber-300">
              {opp.reasons.join(" · ")}
            </div>
          )}
        </div>

        {/* Expanded Decimal Breakdown */}
        {open && (
          <div className="border-t border-border bg-muted/35 p-4 sm:p-5 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[13px] tabular-nums">
              <div>
                <span className="text-muted-foreground block text-xs">Capital Deployed</span>
                <span className="font-semibold">{fmtINR(opp.deployable_capital_inr)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">USDT Purchased</span>
                <span className="font-semibold">{fmtNum(opp.usdt_purchased, 4)} USDT</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Net USDT Received</span>
                <span className="font-semibold">{fmtNum(opp.net_usdt_received, 4)} USDT</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Transfer Fee</span>
                <span className="font-semibold">
                  {opp.withdrawal_fee_usdt} USDT ({opp.fee_source})
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Gross Spread</span>
                <span className="font-semibold">
                  {fmtINR(opp.gross_spread_inr)} ({opp.gross_spread_pct}%)
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Total Charges</span>
                <span className="font-semibold">{fmtINR(opp.total_charges_inr)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Break-Even Sell Price</span>
                <span className="font-semibold">{fmtINR(opp.break_even_sell_price)}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Immediate Bank Receipt</span>
                <span className="font-semibold">{fmtINR(opp.immediate_bank_receipt_inr)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {opp.buy_adv_url && (
                <a
                  href={opp.buy_adv_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25 transition-colors"
                >
                  Open Buy Ad ({opp.buy_merchant}) <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {opp.sell_adv_url && (
                <a
                  href={opp.sell_adv_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold bg-primary/15 text-primary border border-primary/35 hover:bg-primary/25 transition-colors"
                >
                  Open Sell Ad ({opp.sell_merchant}) <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="w-60 shrink-0 border-r border-border bg-card hidden md:flex flex-col sticky top-0 h-screen">
        <div className="px-4 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-bold text-xs shadow-sm">
              E
            </div>
            <div>
              <div className="text-[10px] tracking-[0.18em] text-primary font-semibold uppercase">
                Elvaris Capital
              </div>
              <div className="text-sm font-bold tracking-tight">Arbitrage Terminal</div>
            </div>
          </div>
          <div className="text-[11px] text-muted-foreground mt-2.5 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse inline-block" />
            Live Read-Only Engine
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => setTab(item.id)}
                      className={cn(
                        "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors",
                        active
                          ? "bg-primary/12 text-primary font-semibold"
                          : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      )}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-border text-[11px] text-muted-foreground">
          Read-only decision support. Zero auto-execution.
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-card border-r border-border h-full flex flex-col z-10 shadow-xl">
            <div className="px-4 py-3.5 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center text-primary-foreground font-bold text-xs">
                  E
                </div>
                <div>
                  <div className="text-[10px] tracking-[0.16em] text-primary font-semibold uppercase">
                    Elvaris Capital
                  </div>
                  <div className="text-sm font-bold">Arbitrage Terminal</div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.label}>
                  <div className="px-2 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {group.label}
                  </div>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = tab === item.id;
                      return (
                        <button
                          key={item.id}
                          onClick={() => {
                            setTab(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors",
                            active
                              ? "bg-primary/12 text-primary font-semibold"
                              : "text-muted-foreground hover:bg-accent hover:text-foreground"
                          )}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
        {/* Sticky Top Header */}
        <header className="h-14 border-b border-border bg-card/85 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-2 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden shrink-0"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-base font-semibold tracking-tight truncate">
                {activeNav?.label}
              </h1>
              <p className="text-xs text-muted-foreground hidden sm:block tabular-nums">
                Last Sync (IST): {fmtIST(overview?.last_cycle_at)}
              </p>
            </div>
            {overview && (
              <Badge
                label={`${overview.connected_exchanges_count}/${overview.total_exchanges_count} live`}
                tone={overview.connected_exchanges_count >= 2 ? "green" : "amber"}
                className="hidden xs:inline-flex"
              />
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setManualOpen(true)}
              className="hidden sm:inline-flex"
            >
              <Plus className="w-3.5 h-3.5" />
              Manual Quote
            </Button>
            <Button
              size="sm"
              onClick={triggerManualRefresh}
              disabled={refreshing}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", refreshing && "animate-spin")} />
              <span className="hidden sm:inline">Refresh Live</span>
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8"
              onClick={toggleTheme}
              title={dark ? "Switch to Light theme" : "Switch to Dark theme"}
              aria-label="Toggle theme"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-5 space-y-4 max-w-[1440px] w-full mx-auto">
          {error && (
            <div className="p-3 rounded-xl bg-destructive/12 border border-destructive/30 text-destructive text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {error} — Ensure backend is running on port 8000.
              </span>
            </div>
          )}

          {/* SMART TRADE & PAYMENT FILTER BAR */}
          {showFilterBar && (
            <Card className="overflow-hidden">
              <CardContent className="p-3.5 sm:p-4 space-y-3.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* Amount Input & Presets */}
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center justify-between sm:justify-start gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <IndianRupee className="w-3.5 h-3.5 text-primary" />
                        Trade Amount (Capital)
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        Active: <strong className="text-foreground">{fmtINR(capital, 0)}</strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative w-36 sm:w-40">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                          ₹
                        </span>
                        <Input
                          type="number"
                          min={100}
                          step={500}
                          value={capitalInput}
                          onChange={(e) => setCapitalInput(e.target.value)}
                          className="pl-7 tabular-nums font-semibold"
                          aria-label="Trade capital amount in INR"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {AMOUNT_PRESETS.map((preset) => (
                          <button
                            key={preset.value}
                            type="button"
                            onClick={() => selectPresetAmount(preset.value)}
                            className={cn(
                              "h-8 px-2.5 rounded-md text-xs font-medium border transition-colors tabular-nums",
                              capital === preset.value
                                ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                : "bg-background border-input text-muted-foreground hover:text-foreground hover:bg-accent"
                            )}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Quick Deal Executability Switch */}
                  {tab !== "p2p" && (
                    <div className="space-y-2 shrink-0">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        Deal Status Filter
                      </span>
                      <div className="inline-flex flex-wrap rounded-lg bg-muted p-1 gap-1 w-full sm:w-auto">
                        {[
                          { id: "all", label: `All (${dealCounts.all})` },
                          { id: "executable", label: `Executable (${dealCounts.executable})` },
                          { id: "review", label: `Review (${dealCounts.review})` },
                          { id: "ineligible", label: `Ineligible (${dealCounts.ineligible})` },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setDealFilter(opt.id as DealStatusFilter)}
                            className={cn(
                              "px-2.5 py-1.5 rounded-md text-xs font-medium transition-all flex-1 sm:flex-initial text-center",
                              dealFilter === opt.id
                                ? "bg-card text-foreground shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Payment Methods Row */}
                <div className="pt-2.5 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 mr-1">
                      <CreditCard className="w-3.5 h-3.5 text-primary" />
                      Payment Method:
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedPayments([])}
                      className={cn(
                        "h-7 px-2.5 rounded-full text-xs font-medium border transition-colors",
                        selectedPayments.length === 0
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-background border-input text-muted-foreground hover:text-foreground"
                      )}
                    >
                      All Methods
                    </button>
                    {PAYMENT_OPTIONS.map((pm) => {
                      const active = selectedPayments.includes(pm);
                      return (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => togglePayment(pm)}
                          className={cn(
                            "h-7 px-2.5 rounded-full text-xs font-medium border transition-colors",
                            active
                              ? "bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-zinc-950 dark:border-emerald-500"
                              : "bg-background border-input text-muted-foreground hover:text-foreground hover:bg-accent"
                          )}
                        >
                          {pm}
                        </button>
                      );
                    })}
                  </div>

                  {selectedPayments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedPayments([])}
                      className="text-[11px] text-primary hover:underline self-start sm:self-center shrink-0"
                    >
                      Clear filters
                    </button>
                  )}
                </div>

                {/* Trader Conditions & BTC Balance Filter Row */}
                <div className="pt-2.5 border-t border-border flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-amber-500" />
                      Trader Conditions:
                    </span>
                    <button
                      type="button"
                      onClick={() => setNoConditionsOnly((v) => !v)}
                      role="switch"
                      aria-checked={noConditionsOnly}
                      className={cn(
                        "inline-flex items-center gap-2 h-8 px-3 rounded-lg text-xs font-semibold border transition-colors",
                        noConditionsOnly
                          ? "bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-zinc-950 dark:border-emerald-500 shadow-sm"
                          : "bg-background border-input text-foreground hover:bg-accent"
                      )}
                    >
                      <span
                        className={cn(
                          "w-2 h-2 rounded-full",
                          noConditionsOnly ? "bg-white dark:bg-zinc-950" : "bg-muted-foreground"
                        )}
                      />
                      No Conditions Only {noConditionsOnly ? "(ON)" : "(OFF)"}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground font-medium mr-1">
                      My BTC Balance (Max Req):
                    </span>
                    {[
                      { label: "Any", val: "" },
                      { label: "0 BTC", val: "0" },
                      { label: "0.01", val: "0.01" },
                      { label: "0.05", val: "0.05" },
                      { label: "0.1", val: "0.1" },
                    ].map((opt) => {
                      const active = maxBtcInput === opt.val;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={noConditionsOnly}
                          onClick={() => {
                            setMaxBtcInput(opt.val);
                            setMaxBtc(opt.val === "" ? null : Number(opt.val));
                          }}
                          className={cn(
                            "h-7 px-2.5 rounded-md text-xs font-medium border transition-colors tabular-nums disabled:opacity-45",
                            active
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background border-input text-muted-foreground hover:text-foreground hover:bg-accent"
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                    <div className="relative w-24">
                      <Input
                        type="number"
                        step="0.001"
                        min={0}
                        disabled={noConditionsOnly}
                        placeholder="Custom"
                        value={maxBtcInput}
                        onChange={(e) => setMaxBtcInput(e.target.value)}
                        className="h-7 px-2 text-xs tabular-nums"
                        aria-label="Maximum required BTC balance"
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">BTC</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* OVERVIEW */}
          {tab === "overview" && overview && (
            <div className="space-y-4">
              {/* KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Cheapest Buy USDT
                    </div>
                    <div className="text-xl sm:text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
                      {fmtINR(overview.cheapest_buy?.price)}
                    </div>
                    <div className="text-xs text-muted-foreground truncate mt-1">
                      {overview.cheapest_buy
                        ? `${overview.cheapest_buy.exchange?.toUpperCase()} · ${overview.cheapest_buy.merchant}`
                        : "No matching ad"}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Highest Sell USDT
                    </div>
                    <div className="text-xl sm:text-2xl font-bold tabular-nums text-primary mt-1">
                      {fmtINR(overview.highest_sell?.price)}
                    </div>
                    <div className="text-xs text-muted-foreground truncate mt-1">
                      {overview.highest_sell
                        ? `${overview.highest_sell.exchange?.toUpperCase()} · ${overview.highest_sell.merchant}`
                        : "No matching ad"}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      CoinDCX Spot Ref
                    </div>
                    <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1">
                      {fmtINR(overview.coindcx_usdtinr?.last_price)}
                    </div>
                    <div className="text-xs text-muted-foreground truncate mt-1 tabular-nums">
                      Bid {fmtINR(overview.coindcx_usdtinr?.bid)} · Ask {fmtINR(overview.coindcx_usdtinr?.ask)}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Best Est. Profit
                    </div>
                    <div
                      className={cn(
                        "text-xl sm:text-2xl font-bold tabular-nums mt-1",
                        Number(overview.best_opportunity?.after_tax_profit_inr || 0) >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400"
                      )}
                    >
                      {fmtINR(overview.best_opportunity?.after_tax_profit_inr)}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1 tabular-nums">
                      ROI: {overview.best_opportunity?.net_roi_pct ?? "0"}% after tax
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Executable Deals
                    </div>
                    <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1">
                      {overview.active_opportunities_count}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Of {overview.total_opportunities_count ?? overview.active_opportunities_count} scanned
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4">
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Filtered Liquidity
                    </div>
                    <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1">
                      {fmtNum(overview.total_available_liquidity_usdt, 0)}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      USDT across matching books
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Total Potential Profit Banner (unique non-overlapping executable deals) */}
              {(() => {
                const execList = opportunities.filter(
                  (o: any) =>
                    o.classification === "potentially_executable" &&
                    Number(o.after_tax_profit_inr) > 0
                );
                const sorted = [...execList].sort(
                  (a: any, b: any) =>
                    Number(b.after_tax_profit_inr) - Number(a.after_tax_profit_inr)
                );
                const usedBuy = new Set<string>();
                const usedSell = new Set<string>();
                const uniqueDeals: any[] = [];
                for (const d of sorted) {
                  const bKey = `${d.buy_exchange}:${d.buy_adv_id}`;
                  const sKey = `${d.sell_exchange}:${d.sell_adv_id}`;
                  if (usedBuy.has(bKey) || usedSell.has(sKey)) continue;
                  usedBuy.add(bKey);
                  usedSell.add(sKey);
                  uniqueDeals.push(d);
                }
                const totalAfterTax = uniqueDeals.reduce(
                  (acc, d) => acc + Number(d.after_tax_profit_inr || 0),
                  0
                );
                const totalPreTax = uniqueDeals.reduce(
                  (acc, d) => acc + Number(d.economic_profit_inr || 0),
                  0
                );
                const capitalNeeded = uniqueDeals.length * capital;
                return (
                  <Card className="border-emerald-500/30 bg-emerald-500/[0.04] dark:bg-emerald-500/[0.06]">
                    <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          Total Profit Potential Right Now (Non-Overlapping Deals)
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          Completing all <strong className="text-foreground">{uniqueDeals.length}</strong> unique executable trades
                          {execList.length > uniqueDeals.length
                            ? ` (from ${execList.length} total, deduplicated by ad)`
                            : ""}{" "}
                          · Pre-tax: <strong className="text-foreground">{fmtINR(totalPreTax)}</strong>
                          {" · "}Capital needed if simultaneous: <strong className="text-foreground">{fmtINR(capitalNeeded, 0)}</strong>
                        </div>
                      </div>
                      <div className="text-left sm:text-right shrink-0">
                        <div className="text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          +{fmtINR(totalAfterTax)}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Est. after tax · Live (5s refresh)
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })()}

              {/* Monthly Target Bar */}
              <Card>
                <CardContent className="p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-muted-foreground uppercase text-[10px] font-semibold tracking-wider block">
                      Monthly Realised After-Tax Target Progress
                    </span>
                    <span className="font-semibold tabular-nums text-sm">
                      {fmtINR(overview.monthly_realised_profit_inr)} / {fmtINR(overview.monthly_target_inr, 0)}{" "}
                      ({overview.monthly_target_progress_pct}%)
                    </span>
                  </div>
                  <div className="flex-1 max-w-md bg-muted h-2.5 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{
                        width: `${Math.min(100, Math.max(0, overview.monthly_target_progress_pct))}%`,
                      }}
                    />
                  </div>
                  <div className="md:text-right tabular-nums text-[11px] text-muted-foreground">
                    Daily: {fmtINR(overview.daily_realised_profit_inr)} · Fees: {fmtINR(overview.total_fees_paid_inr)} · TDS:{" "}
                    {fmtINR(overview.tds_withheld_inr)}
                  </div>
                </CardContent>
              </Card>

              {/* Filtered Deals List */}
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      Detected Arbitrage Deals
                      <Badge label={`${filteredOverviewDeals.length} shown`} tone="secondary" />
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Amount: {fmtINR(capital, 0)} · Payment:{" "}
                      {selectedPayments.length ? selectedPayments.join(", ") : "All Methods"}
                    </CardDescription>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => setTab("arbitrage")}>
                    Open Full Scanner
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3">
                  {filteredOverviewDeals.slice(0, 12).map((opp: any, idx: number) =>
                    renderDealCard(opp, idx, "ov")
                  )}
                  {filteredOverviewDeals.length === 0 && (
                    <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-2">
                      <p className="text-sm font-medium">No matching deals for this filter</p>
                      <p className="text-xs text-muted-foreground">
                        Try switching Status to &ldquo;All&rdquo;, changing the payment method, or adjusting your trade amount.
                      </p>
                      {dealFilter !== "all" && (
                        <Button variant="outline" size="sm" onClick={() => setDealFilter("all")}>
                          Show All Deals
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* ARBITRAGE SCANNER */}
          {tab === "arbitrage" && (
            <Card>
              <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    Arbitrage Scanner
                    <Badge label={`${filteredScannerDeals.length} deals`} tone="blue" />
                    <Badge label={`${dealCounts.executable} executable`} tone="green" />
                  </CardTitle>
                  <CardDescription className="mt-1">
                    Full cross-exchange &amp; same-exchange scan for {fmtINR(capital, 0)} via{" "}
                    {selectedPayments.length ? selectedPayments.join(", ") : "All Payment Methods"}.
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Select value={rankMode} onChange={(e) => setRankMode(e.target.value)}>
                    <option value="score">Rank: Composite Score</option>
                    <option value="profit">Rank: Highest Profit</option>
                    <option value="roi">Rank: Highest ROI %</option>
                    <option value="lowest_cost">Rank: Lowest Charges</option>
                    <option value="fastest">Rank: Fastest Settlement</option>
                  </Select>
                  <div className="flex items-center gap-1.5">
                    <span className="text-muted-foreground whitespace-nowrap">Min Profit ₹</span>
                    <Input
                      type="number"
                      value={minProfitInr}
                      onChange={(e) => setMinProfitInr(Number(e.target.value) || 0)}
                      className="w-20 h-9 tabular-nums"
                    />
                  </div>
                  <label className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-border bg-muted/40 cursor-pointer">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={allowSameEx}
                      onChange={(e) => setAllowSameEx(e.target.checked)}
                    />
                    Same-exchange
                  </label>
                  <label className="flex items-center gap-1.5 px-2 py-1 rounded-md border border-border bg-muted/40 cursor-pointer">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={verifiedOnlyArb}
                      onChange={(e) => setVerifiedOnlyArb(e.target.checked)}
                    />
                    Verified only
                  </label>
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                {filteredScannerDeals.map((o, idx) => renderDealCard(o, idx, "scan"))}
                {filteredScannerDeals.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-2">
                    <p className="text-sm font-medium">No arbitrage deals match current filters</p>
                    <p className="text-xs text-muted-foreground">
                      Adjust trade amount, payment methods, or switch to &ldquo;All&rdquo; status to inspect rejected deals.
                    </p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* P2P MARKETS */}
          {tab === "p2p" && (
            <Card>
              <CardHeader className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <CardTitle>Live P2P Order Book ({p2pAds.length} ads)</CardTitle>
                  <CardDescription className="mt-1">
                    Filtered by {selectedPayments.length ? selectedPayments.join(", ") : "all payment methods"}
                    {matchAmountInP2P ? ` and order limits covering ${fmtINR(capital, 0)}` : ""}.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div className="inline-flex rounded-lg bg-muted p-1">
                    <button
                      onClick={() => {
                        setP2pDir("BUY");
                        setP2pSort("price_asc");
                      }}
                      className={cn(
                        "px-3 py-1.5 rounded-md font-medium transition-all",
                        p2pDir === "BUY"
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Buy USDT
                    </button>
                    <button
                      onClick={() => {
                        setP2pDir("SELL");
                        setP2pSort("price_desc");
                      }}
                      className={cn(
                        "px-3 py-1.5 rounded-md font-medium transition-all",
                        p2pDir === "SELL"
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      Sell USDT
                    </button>
                  </div>

                  <Select value={p2pExchange} onChange={(e) => setP2pExchange(e.target.value)}>
                    <option value="all">All Connected</option>
                    <option value="binance">Binance P2P</option>
                    <option value="bybit">Bybit P2P</option>
                    <option value="redotpay">RedotPay (Manual)</option>
                  </Select>

                  <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-muted/40 cursor-pointer">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={matchAmountInP2P}
                      onChange={(e) => setMatchAmountInP2P(e.target.checked)}
                    />
                    Fits {fmtINR(capital, 0)}
                  </label>

                  <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-muted/40 cursor-pointer">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={p2pVerified}
                      onChange={(e) => setP2pVerified(e.target.checked)}
                    />
                    Verified
                  </label>
                </div>
              </CardHeader>

              <CardContent>
                {/* Mobile Card List */}
                <div className="space-y-2.5 md:hidden">
                  {p2pAds.map((a) => (
                    <div key={a.id} className="rounded-xl border border-border bg-muted/20 p-3 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="uppercase font-bold">{a.exchange_code}</span>
                          <Badge
                            label={a.data_source}
                            tone={a.data_source === "live" ? "green" : a.data_source === "manual" ? "amber" : "red"}
                          />
                        </div>
                        <span
                          className={cn(
                            "text-base font-bold tabular-nums",
                            p2pDir === "BUY"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-primary"
                          )}
                        >
                          {fmtINR(a.price)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {a.merchant_name} {a.is_verified_merchant && "✓"}
                        </span>
                        <span className="tabular-nums">
                          {a.completion_rate}% ({a.completed_orders})
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 tabular-nums text-[11px] bg-card rounded-lg p-2 border border-border/60">
                        <div>Avail: {fmtNum(a.available_qty)} USDT</div>
                        <div>Limits: {fmtINR(a.min_order_fiat, 0)}–{fmtINR(a.max_order_fiat, 0)}</div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        {a.restrictions?.has_conditions ? (
                          (a.restrictions.summary || []).map((c: string) => (
                            <Badge key={c} label={`Restricted: ${c}`} tone="amber" className="text-[11px]" />
                          ))
                        ) : (
                          <Badge label="No Conditions" tone="green" className="text-[11px]" />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1">
                          {(a.payment_methods || []).slice(0, 3).map((m: string) => (
                            <Badge key={m} label={m} tone="outline" className="text-[10px]" />
                          ))}
                        </div>
                        {a.adv_url && (
                          <a
                            href={a.adv_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary font-medium inline-flex items-center gap-1"
                          >
                            Open <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-[13px] text-left tabular-nums">
                    <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-3 px-2.5">Exchange</th>
                        <th className="py-3 px-2.5">Merchant</th>
                        <th className="py-3 px-2.5">Price</th>
                        <th className="py-3 px-2.5">Available</th>
                        <th className="py-3 px-2.5">Limits (INR)</th>
                        <th className="py-3 px-2.5">Payment Methods</th>
                        <th className="py-3 px-2.5">Conditions</th>
                        <th className="py-3 px-2.5">Completion</th>
                        <th className="py-3 px-2.5">Age</th>
                        <th className="py-3 px-2.5">Open</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p2pAds.map((a) => (
                        <tr key={a.id} className="border-b border-border/50 hover:bg-muted/40 transition-colors">
                          <td className="py-2.5 px-2 uppercase font-semibold">
                            <div className="flex items-center gap-1.5">
                              {a.exchange_code}
                              <Badge
                                label={a.data_source}
                                tone={a.data_source === "live" ? "green" : a.data_source === "manual" ? "amber" : "red"}
                              />
                            </div>
                          </td>
                          <td className="py-2.5 px-2 font-medium">
                            {a.merchant_name}{" "}
                            {a.is_verified_merchant && (
                              <span className="text-emerald-600 dark:text-emerald-400">✓</span>
                            )}
                          </td>
                          <td
                            className={cn(
                              "py-2.5 px-2 font-bold",
                              p2pDir === "BUY"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-primary"
                            )}
                          >
                            {fmtINR(a.price)}
                          </td>
                          <td className="py-2.5 px-2">{fmtNum(a.available_qty)} USDT</td>
                          <td className="py-2.5 px-2 text-muted-foreground">
                            {fmtINR(a.min_order_fiat, 0)} – {fmtINR(a.max_order_fiat, 0)}
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex flex-wrap gap-1 max-w-[240px]">
                              {(a.payment_methods || []).slice(0, 3).map((m: string) => (
                                <Badge key={m} label={m} tone="outline" className="text-[10px] py-0" />
                              ))}
                              {(a.payment_methods || []).length > 3 && (
                                <span className="text-[10px] text-muted-foreground">
                                  +{a.payment_methods.length - 3}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex flex-wrap gap-1 max-w-[190px]">
                              {a.restrictions?.has_conditions ? (
                                (a.restrictions.summary || []).map((c: string) => (
                                  <Badge key={c} label={c} tone="amber" className="text-[11px]" />
                                ))
                              ) : (
                                <Badge label="Open" tone="green" className="text-[11px]" />
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-2">
                            {a.completion_rate}% ({a.completed_orders})
                          </td>
                          <td className="py-2.5 px-2 text-muted-foreground">{fmtAge(a.data_age_seconds)}</td>
                          <td className="py-2.5 px-2">
                            {a.adv_url && (
                              <a
                                href={a.adv_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary hover:underline inline-flex items-center gap-1"
                              >
                                Open <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {p2pAds.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground mt-2">
                    No P2P ads match your current amount ({fmtINR(capital, 0)}) and payment filter. Try unchecking &ldquo;Fits {fmtINR(capital, 0)}&rdquo; or clearing payment filters.
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* SPOT MARKETS */}
          {tab === "spot" && (
            <Card>
              <CardHeader>
                <CardTitle>Live Spot Markets (CoinDCX Public API)</CardTitle>
                <CardDescription>Real-time INR &amp; USDT spot order book references.</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left tabular-nums">
                    <thead className="text-xs uppercase text-muted-foreground border-b border-border">
                      <tr>
                        <th className="py-3 px-2.5">Exchange</th>
                        <th className="py-3 px-2.5">Symbol</th>
                        <th className="py-3 px-2.5">Bid</th>
                        <th className="py-3 px-2.5">Ask</th>
                        <th className="py-3 px-2.5">Last</th>
                        <th className="py-3 px-2.5">24h High / Low</th>
                        <th className="py-3 px-2.5">24h %</th>
                        <th className="py-3 px-2.5">Age</th>
                      </tr>
                    </thead>
                    <tbody>
                      {spotTickers.map((t) => (
                        <tr key={`${t.exchange_code}-${t.symbol}`} className="border-b border-border/50 hover:bg-muted/40">
                          <td className="py-2 px-2 uppercase font-semibold">{t.exchange_code}</td>
                          <td className="py-2 px-2 font-semibold text-primary">{t.symbol}</td>
                          <td className="py-2 px-2">{fmtNum(t.bid)}</td>
                          <td className="py-2 px-2">{fmtNum(t.ask)}</td>
                          <td className="py-2 px-2 font-bold">{fmtNum(t.last_price)}</td>
                          <td className="py-2 px-2 text-muted-foreground">
                            {fmtNum(t.high_24h)} / {fmtNum(t.low_24h)}
                          </td>
                          <td
                            className={cn(
                              "py-2 px-2 font-medium",
                              Number(t.change_24h_pct) >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            )}
                          >
                            {t.change_24h_pct}%
                          </td>
                          <td className="py-2 px-2 text-muted-foreground">{fmtAge(t.data_age_seconds)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {tab === "networks" && <NetworksView networks={networks} onReload={() => loadTabData("networks")} />}
          {tab === "merchants" && <MerchantsView merchants={merchants} />}
          {tab === "portfolio" && <PortfolioView portfolio={portfolio} onReload={() => loadTabData("portfolio")} />}
          {tab === "calculator" && (
            <ProfitCalculatorView
              defaultCapital={capital}
              defaultBuy={Number(overview?.cheapest_buy?.price || 99.73)}
              defaultSell={Number(overview?.highest_sell?.price || 104.0)}
            />
          )}
          {tab === "analytics" && <AnalyticsView history={history} dark={dark} />}
          {tab === "journal" && <JournalView journal={journal} onReload={() => loadTabData("journal")} />}
          {tab === "banking" && <BankingView banking={banking} onReload={() => loadTabData("banking")} />}
          {tab === "tax" && <TaxView tax={tax} />}
          {tab === "alerts" && <AlertsView alerts={alerts} onReload={() => loadTabData("alerts")} />}
          {tab === "exchanges" && <ExchangesView exchanges={exchanges} />}
          {tab === "logs" && <LogsView logs={logs} />}
          {tab === "settings" && (
            <Card>
              <CardHeader>
                <CardTitle>Terminal Settings</CardTitle>
                <CardDescription>Runtime configuration, theme, and security posture.</CardDescription>
              </CardHeader>
              <CardContent className="text-xs space-y-2.5">
                <div className="flex items-center justify-between py-2 border-b border-border/50">
                  <span className="text-muted-foreground">Appearance Theme</span>
                  <Button variant="outline" size="sm" onClick={toggleTheme}>
                    {dark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                    {dark ? "Switch to Light Mode" : "Switch to Dark Mode"}
                  </Button>
                </div>
                <p>
                  <span className="text-muted-foreground">Backend API: </span>
                  <span className="font-mono">http://127.0.0.1:8000</span>
                </p>
                <p>
                  <span className="text-muted-foreground">Interactive API Docs: </span>
                  <a
                    href="http://127.0.0.1:8000/docs"
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary hover:underline"
                  >
                    http://127.0.0.1:8000/docs
                  </a>
                </p>
                <p>
                  <span className="text-muted-foreground">Database: </span>
                  Local SQLite with WAL mode (<span className="font-mono">data/elvaris.db</span>)
                </p>
                <p>
                  <span className="text-muted-foreground">Security: </span>
                  Localhost-only binding, Fernet-encrypted API credentials, secret redaction in logs.
                </p>
              </CardContent>
            </Card>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed bottom-0 inset-x-0 z-30 md:hidden border-t border-border bg-card/95 backdrop-blur-md grid grid-cols-5 h-14">
        {[
          { id: "overview", label: "Overview", icon: LayoutDashboard },
          { id: "arbitrage", label: "Scanner", icon: Activity },
          { id: "p2p", label: "P2P", icon: ArrowRightLeft },
          { id: "calculator", label: "Calc", icon: Calculator },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors",
                active ? "text-primary" : "text-muted-foreground"
              )}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-muted-foreground"
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Manual Quote Modal */}
      {manualOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md shadow-xl">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Import Manual P2P Quote</CardTitle>
                <CardDescription className="mt-1">
                  For platforms without public P2P APIs (RedotPay, Bitget, OKX, etc.).
                </CardDescription>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setManualOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <Select
                  value={manualForm.exchange_code}
                  onChange={(e) => setManualForm({ ...manualForm, exchange_code: e.target.value })}
                >
                  {["redotpay", "bitget", "kucoin", "okx", "htx", "mexc", "gateio", "bingx", "coinex"].map((c) => (
                    <option key={c} value={c}>{c.toUpperCase()}</option>
                  ))}
                </Select>
                <Select
                  value={manualForm.direction}
                  onChange={(e) => setManualForm({ ...manualForm, direction: e.target.value })}
                >
                  <option value="BUY">User BUY USDT</option>
                  <option value="SELL">User SELL USDT</option>
                </Select>
                <Input
                  type="number"
                  step="any"
                  value={manualForm.price}
                  onChange={(e) => setManualForm({ ...manualForm, price: Number(e.target.value) })}
                  placeholder="Price INR"
                />
                <Input
                  type="number"
                  step="any"
                  value={manualForm.available_qty}
                  onChange={(e) => setManualForm({ ...manualForm, available_qty: Number(e.target.value) })}
                  placeholder="USDT Qty"
                />
                <Input
                  type="number"
                  value={manualForm.min_order_fiat}
                  onChange={(e) => setManualForm({ ...manualForm, min_order_fiat: Number(e.target.value) })}
                  placeholder="Min INR"
                />
                <Input
                  type="number"
                  value={manualForm.max_order_fiat}
                  onChange={(e) => setManualForm({ ...manualForm, max_order_fiat: Number(e.target.value) })}
                  placeholder="Max INR"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button variant="outline" onClick={() => setManualOpen(false)}>Cancel</Button>
                <Button onClick={submitManualQuote}>Save Manual Quote</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
