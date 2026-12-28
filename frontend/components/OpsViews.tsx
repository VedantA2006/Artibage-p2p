"use client";

import { useState } from "react";
import { API_BASE, apiFetch, fmtINR, fmtIST, fmtNum } from "@/lib/api";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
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
} from "@/components/ui";

export { Badge };

export function NetworksView({ networks, onReload }: { networks: any[]; onReload: () => void }) {
  const [buyEx, setBuyEx] = useState("binance");
  const [sellEx, setSellEx] = useState("bybit");
  const [compare, setCompare] = useState<any>(null);

  const runCompare = async () => {
    const data = await apiFetch(
      `/networks/compare?buy_exchange=${buyEx}&sell_exchange=${sellEx}&usdt_price_inr=100&usdt_qty=1000`
    );
    setCompare(data);
  };

  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <CardTitle>Network Compatibility Optimizer</CardTitle>
          <CardDescription className="mt-1">
            Compare supported transfer rails, withdrawal fees, and estimated settlement times.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={buyEx} onChange={(e) => setBuyEx(e.target.value)}>
            {["binance", "bybit", "coindcx", "bitget", "kucoin", "okx", "redotpay"].map((x) => (
              <option key={x} value={x}>Buy: {x.toUpperCase()}</option>
            ))}
          </Select>
          <Select value={sellEx} onChange={(e) => setSellEx(e.target.value)}>
            {["binance", "bybit", "coindcx", "bitget", "kucoin", "okx", "redotpay"].map((x) => (
              <option key={x} value={x}>Sell: {x.toUpperCase()}</option>
            ))}
          </Select>
          <Button onClick={runCompare} size="sm">Compare</Button>
          <Button onClick={onReload} variant="outline" size="sm">Reload</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {compare && (
          <div className="p-3 bg-muted/50 border border-border rounded-lg text-xs">
            <span className="text-muted-foreground">
              Compatible networks for {compare.buy_exchange.toUpperCase()} → {compare.sell_exchange.toUpperCase()}:{" "}
            </span>
            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
              {compare.compatible_count}
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {compare.options.map((o: any) => (
                <div
                  key={o.network}
                  className="px-2.5 py-1.5 rounded-md bg-card border border-border tabular-nums"
                >
                  <span className="font-semibold text-primary">{o.network}</span> ·{" "}
                  {o.total_fee_usdt} USDT ({fmtINR(o.estimated_cost_inr)}) · ~{o.estimated_minutes}m
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left tabular-nums">
            <thead className="text-xs uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="py-2.5 px-2">Exchange</th>
                <th className="py-2.5 px-2">Network</th>
                <th className="py-2.5 px-2">WD Fee (USDT)</th>
                <th className="py-2.5 px-2">Min WD</th>
                <th className="py-2.5 px-2">Est. Time</th>
                <th className="py-2.5 px-2">Source</th>
              </tr>
            </thead>
            <tbody>
              {networks.map((n) => (
                <tr key={n.id} className="border-b border-border/50 hover:bg-muted/40 transition-colors">
                  <td className="py-2 px-2 uppercase font-semibold">{n.exchange_code}</td>
                  <td className="py-2 px-2 text-primary font-medium">{n.network}</td>
                  <td className="py-2 px-2">{n.withdrawal_fee}</td>
                  <td className="py-2 px-2">{n.min_withdrawal}</td>
                  <td className="py-2 px-2">{n.estimated_minutes} min</td>
                  <td className="py-2 px-2">
                    <Badge label={n.source === "live_api" ? "LIVE" : "ESTIMATED"} tone={n.source === "live_api" ? "green" : "amber"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function MerchantsView({ merchants }: { merchants: any[] }) {
  return (
    <Card>
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <CardTitle>Merchant Intelligence ({merchants.length})</CardTitle>
          <CardDescription className="mt-1 text-amber-700 dark:text-amber-400">
            High completion rate does not guarantee safety against bank freezes or chargebacks.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left tabular-nums">
            <thead className="text-xs uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="py-2.5 px-2">Exchange</th>
                <th className="py-2.5 px-2">Merchant</th>
                <th className="py-2.5 px-2">Verified</th>
                <th className="py-2.5 px-2">Orders</th>
                <th className="py-2.5 px-2">Completion</th>
                <th className="py-2.5 px-2">Last Price</th>
                <th className="py-2.5 px-2">Obs.</th>
                <th className="py-2.5 px-2">Risk Flags</th>
              </tr>
            </thead>
            <tbody>
              {merchants.map((m) => (
                <tr key={m.id} className="border-b border-border/50 hover:bg-muted/40 transition-colors">
                  <td className="py-2 px-2 uppercase font-semibold">{m.exchange_code}</td>
                  <td className="py-2 px-2 font-medium">{m.merchant_name}</td>
                  <td className="py-2 px-2">
                    {m.is_verified ? <Badge label="Verified" tone="green" /> : <Badge label="Standard" tone="gray" />}
                  </td>
                  <td className="py-2 px-2">{m.completed_orders}</td>
                  <td className="py-2 px-2">{m.completion_rate}%</td>
                  <td className="py-2 px-2">{fmtINR(m.avg_price_inr)}</td>
                  <td className="py-2 px-2">{m.observations}</td>
                  <td className="py-2 px-2 text-amber-700 dark:text-amber-400 text-[11px]">
                    {m.warnings?.join(", ") || "OK"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function PortfolioView({ portfolio, onReload }: { portfolio: any; onReload: () => void }) {
  const [form, setForm] = useState({
    account_type: "bank",
    label: "HDFC Operating",
    exchange_code: "",
    asset: "INR",
    balance: "100000",
  });
  const add = async () => {
    await apiFetch("/portfolio", { method: "POST", body: JSON.stringify(form) });
    onReload();
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground uppercase font-semibold">Total INR Capital</div>
            <div className="text-xl sm:text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {fmtINR(portfolio?.summary?.total_inr)}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground uppercase font-semibold">Total USDT Inventory</div>
            <div className="text-xl sm:text-2xl font-bold tabular-nums text-primary mt-1">
              {fmtNum(portfolio?.summary?.total_usdt)} USDT
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="text-xs text-muted-foreground uppercase font-semibold">TDS Receivable</div>
            <div className="text-xl sm:text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-1">
              {fmtINR(portfolio?.summary?.total_tds_receivable_inr)}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Add Balance Entry (Manual)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-2 text-xs">
            <Select value={form.account_type} onChange={(e) => setForm({ ...form, account_type: e.target.value })}>
              <option value="bank">Bank</option>
              <option value="exchange">Exchange</option>
              <option value="wallet">Wallet</option>
              <option value="tds_receivable">TDS Receivable</option>
            </Select>
            <Input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Account label" />
            <Input value={form.exchange_code} onChange={(e) => setForm({ ...form, exchange_code: e.target.value })} placeholder="Exchange (opt)" />
            <Select value={form.asset} onChange={(e) => setForm({ ...form, asset: e.target.value })}>
              <option value="INR">INR</option>
              <option value="USDT">USDT</option>
              <option value="USDC">USDC</option>
            </Select>
            <Input value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value })} placeholder="Balance" className="tabular-nums" />
            <Button onClick={add}>Add Balance</Button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left tabular-nums">
              <thead className="text-[11px] uppercase text-muted-foreground border-b border-border">
                <tr>
                  <th className="py-2 px-2">Type</th>
                  <th className="py-2 px-2">Label</th>
                  <th className="py-2 px-2">Exchange</th>
                  <th className="py-2 px-2">Asset</th>
                  <th className="py-2 px-2">Balance</th>
                  <th className="py-2 px-2">Source</th>
                </tr>
              </thead>
              <tbody>
                {(portfolio?.items || []).map((b: any) => (
                  <tr key={b.id} className="border-b border-border/50 hover:bg-muted/40">
                    <td className="py-2 px-2 uppercase">{b.account_type}</td>
                    <td className="py-2 px-2 font-medium">{b.label}</td>
                    <td className="py-2 px-2 uppercase">{b.exchange_code || "—"}</td>
                    <td className="py-2 px-2">{b.asset}</td>
                    <td className="py-2 px-2">{b.asset === "INR" ? fmtINR(b.balance) : fmtNum(b.balance)}</td>
                    <td className="py-2 px-2"><Badge label={b.source} tone="gray" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function AnalyticsView({ history, dark = true }: { history: any; dark?: boolean }) {
  const chartData = (history?.snapshots || [])
    .filter((s: any) => s.best_buy_price)
    .map((s: any) => ({
      time: fmtIST(s.recorded_at),
      exchange: s.exchange_code.toUpperCase(),
      buy: Number(s.best_buy_price),
      sell: Number(s.best_sell_price || s.best_buy_price),
    }));

  const axisColor = dark ? "#a1a1aa" : "#64748b";
  const gridColor = dark ? "#27272a" : "#e2e8f0";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Observed Historical Price Snapshots ({chartData.length} real records)</CardTitle>
        <CardDescription>
          Live snapshots captured during terminal runtime (zero simulated filler data).
        </CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No historical data collected yet. Keep the terminal running to build real historical records.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="time" tick={{ fill: axisColor, fontSize: 10 }} />
                <YAxis domain={["auto", "auto"]} tick={{ fill: axisColor, fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: dark ? "#09090b" : "#ffffff",
                    border: `1px solid ${gridColor}`,
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: dark ? "#fafafa" : "#0f172a",
                  }}
                />
                <Line type="monotone" dataKey="buy" stroke="#10b981" name="Best Buy (INR)" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="sell" stroke="#3b82f6" name="Best Sell (INR)" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function JournalView({ journal, onReload }: { journal: any[]; onReload: () => void }) {
  const [form, setForm] = useState({
    ledger_type: "real",
    buy_exchange: "binance",
    sell_exchange: "bybit",
    buy_rate_inr: 99.73,
    sell_rate_inr: 102.5,
    usdt_qty: 1000,
    network: "BEP20",
    transfer_fee_usdt: 0.01,
    notes: "",
  });

  const add = async () => {
    await apiFetch("/journal", { method: "POST", body: JSON.stringify(form) });
    onReload();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Trade Journal ({journal.length} entries)</CardTitle>
          <CardDescription>Log executed or simulated trades with VDA tax separation.</CardDescription>
        </div>
        <a
          href={`${API_BASE}/journal/export/csv`}
          className="inline-flex items-center h-8 px-3 rounded-md border border-input bg-background hover:bg-accent text-xs font-medium transition-colors"
        >
          Export CSV
        </a>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2 text-xs">
          <Select value={form.ledger_type} onChange={(e) => setForm({ ...form, ledger_type: e.target.value })}>
            <option value="real">Real Trade</option>
            <option value="simulated">Simulated Trade</option>
          </Select>
          <Input value={form.buy_exchange} onChange={(e) => setForm({ ...form, buy_exchange: e.target.value })} placeholder="Buy Ex" />
          <Input value={form.sell_exchange} onChange={(e) => setForm({ ...form, sell_exchange: e.target.value })} placeholder="Sell Ex" />
          <Input type="number" step="any" value={form.buy_rate_inr} onChange={(e) => setForm({ ...form, buy_rate_inr: Number(e.target.value) })} placeholder="Buy Rate" className="tabular-nums" />
          <Input type="number" step="any" value={form.sell_rate_inr} onChange={(e) => setForm({ ...form, sell_rate_inr: Number(e.target.value) })} placeholder="Sell Rate" className="tabular-nums" />
          <Input type="number" step="any" value={form.usdt_qty} onChange={(e) => setForm({ ...form, usdt_qty: Number(e.target.value) })} placeholder="USDT Qty" className="tabular-nums" />
          <Input value={form.network} onChange={(e) => setForm({ ...form, network: e.target.value })} placeholder="Network" />
          <Input type="number" step="any" value={form.transfer_fee_usdt} onChange={(e) => setForm({ ...form, transfer_fee_usdt: Number(e.target.value) })} placeholder="Fee USDT" className="tabular-nums" />
          <Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes / Ref" />
          <Button onClick={add}>Record Trade</Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px] text-left tabular-nums">
            <thead className="text-xs uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="py-2 px-2">UID</th>
                <th className="py-2 px-2">Ledger</th>
                <th className="py-2 px-2">Route</th>
                <th className="py-2 px-2">Buy / Sell</th>
                <th className="py-2 px-2">USDT</th>
                <th className="py-2 px-2">Econ Profit</th>
                <th className="py-2 px-2">Est Tax</th>
                <th className="py-2 px-2">TDS</th>
                <th className="py-2 px-2">After-Tax</th>
              </tr>
            </thead>
            <tbody>
              {journal.map((t) => (
                <tr key={t.id} className="border-b border-border/50 hover:bg-muted/40">
                  <td className="py-2 px-2 font-mono text-[11px]">{t.trade_uid}</td>
                  <td className="py-2 px-2"><Badge label={t.ledger_type} tone={t.ledger_type === "real" ? "green" : "blue"} /></td>
                  <td className="py-2 px-2 uppercase">{t.buy_exchange} → {t.sell_exchange}</td>
                  <td className="py-2 px-2">{fmtINR(t.buy_rate_inr)} / {fmtINR(t.sell_rate_inr)}</td>
                  <td className="py-2 px-2">{fmtNum(t.usdt_qty)}</td>
                  <td className="py-2 px-2">{fmtINR(t.economic_profit_inr)}</td>
                  <td className="py-2 px-2 text-amber-600 dark:text-amber-400">{fmtINR(t.estimated_tax_inr)}</td>
                  <td className="py-2 px-2 text-blue-600 dark:text-blue-400">{fmtINR(t.tds_withheld_inr)}</td>
                  <td className={`py-2 px-2 font-semibold ${Number(t.after_tax_profit_inr) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                    {fmtINR(t.after_tax_profit_inr)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function ExchangesView({ exchanges }: { exchanges: any[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>API Integration Registry ({exchanges.length} platforms)</CardTitle>
        <CardDescription>Live public endpoints and manual-import integration statuses.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] uppercase text-muted-foreground border-b border-border">
              <tr>
                <th className="py-2.5 px-2">Platform</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 px-2">FIU Status</th>
                <th className="py-2.5 px-2">API Type</th>
                <th className="py-2.5 px-2">Ads</th>
                <th className="py-2.5 px-2">Latency</th>
                <th className="py-2.5 px-2">Notes / Limitations</th>
              </tr>
            </thead>
            <tbody>
              {exchanges.map((e) => (
                <tr key={e.code} className="border-b border-border/50 hover:bg-muted/40 transition-colors">
                  <td className="py-2 px-2 font-medium">{e.name}</td>
                  <td className="py-2 px-2">
                    <Badge
                      label={e.status}
                      tone={e.status === "connected" ? "green" : e.status === "auth_required" ? "amber" : e.status === "error" ? "red" : "gray"}
                    />
                  </td>
                  <td className="py-2 px-2 text-muted-foreground">{e.fiu_registered}</td>
                  <td className="py-2 px-2 font-mono text-[11px]">{e.p2p_api_type}</td>
                  <td className="py-2 px-2 tabular-nums">{e.ads_collected_last}</td>
                  <td className="py-2 px-2 tabular-nums">{e.last_latency_ms ? `${e.last_latency_ms}ms` : "—"}</td>
                  <td className="py-2 px-2 text-muted-foreground max-w-md">{e.limitations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function TaxView({ tax }: { tax: any }) {
  if (!tax) return null;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Taxable Gain (FY 26-27)", val: fmtINR(tax.taxable_gain_inr), cls: "text-foreground" },
          { label: "Est. Tax Liability", val: fmtINR(tax.estimated_tax_liability_inr), cls: "text-amber-600 dark:text-amber-400" },
          { label: "TDS Withheld (Credit)", val: fmtINR(tax.tds_withheld_inr), cls: "text-blue-600 dark:text-blue-400" },
          { label: "Additional Payable", val: fmtINR(tax.additional_tax_payable_inr), cls: "text-rose-600 dark:text-rose-400" },
        ].map((k) => (
          <Card key={k.label}>
            <CardContent className="p-4">
              <div className="text-[11px] text-muted-foreground uppercase font-medium">{k.label}</div>
              <div className={`text-lg font-bold tabular-nums mt-1 ${k.cls}`}>{k.val}</div>
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Indian VDA Tax Framework (Official Defaults)</CardTitle>
        </CardHeader>
        <CardContent className="text-xs space-y-2">
          <p><span className="text-muted-foreground font-medium">Section 115BBH:</span> {tax.rules.section_115bbh_rate}</p>
          <p><span className="text-muted-foreground font-medium">Section 194S:</span> {tax.rules.section_194s_tds_rate}</p>
          <p><span className="text-muted-foreground font-medium">Fee Deduction:</span> {tax.rules.fee_deduction}</p>
          <p><span className="text-muted-foreground font-medium">Loss Set-off:</span> {tax.rules.loss_set_off}</p>
          <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-lg text-amber-800 dark:text-amber-300 mt-2">
            {tax.disclaimer}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export function LogsView({ logs }: { logs: any[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>System Logs (Secrets Redacted)</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-1 font-mono text-[11px] max-h-[600px] overflow-y-auto">
          {logs.map((l) => (
            <div key={l.id} className="flex flex-wrap sm:flex-nowrap gap-2 sm:gap-3 border-b border-border/40 py-1.5">
              <span className="text-muted-foreground shrink-0">{fmtIST(l.created_at)}</span>
              <span className={l.level === "ERROR" ? "text-rose-600 dark:text-rose-400 font-semibold" : "text-emerald-600 dark:text-emerald-400 font-semibold"}>
                {l.level}
              </span>
              <span className="text-primary shrink-0">{l.component}</span>
              <span className="text-foreground break-all">{l.message}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function AlertsView({ alerts, onReload }: { alerts: any; onReload: () => void }) {
  const [form, setForm] = useState({
    name: "High Spread Alert",
    condition_type: "net_profit_gt",
    threshold: "500",
    exchange_filter: "",
  });
  const createRule = async () => {
    await apiFetch("/alerts/rules", { method: "POST", body: JSON.stringify(form) });
    onReload();
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Alert Rules</CardTitle>
        <CardDescription>Trigger notifications when spread or ROI crosses thresholds.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2 text-xs">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Rule name" />
          <Select value={form.condition_type} onChange={(e) => setForm({ ...form, condition_type: e.target.value })}>
            <option value="net_profit_gt">After-Tax Profit &gt;</option>
            <option value="roi_gt">Net ROI % &gt;</option>
            <option value="buy_price_lt">Buy Price &lt;</option>
            <option value="sell_price_gt">Sell Price &gt;</option>
          </Select>
          <Input value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} placeholder="Threshold" className="tabular-nums" />
          <Input value={form.exchange_filter} onChange={(e) => setForm({ ...form, exchange_filter: e.target.value })} placeholder="Route filter (opt)" />
          <Button onClick={createRule}>Create Rule</Button>
        </div>
        <div className="text-xs text-muted-foreground">
          Active Rules: {(alerts?.rules || []).length} · Triggered History: {(alerts?.history || []).length}
        </div>
      </CardContent>
    </Card>
  );
}

export function BankingView({ banking, onReload }: { banking: any; onReload: () => void }) {
  const [form, setForm] = useState({
    direction: "out",
    amount_inr: 100000,
    payment_method: "IMPS",
    bank_label: "Primary Bank",
    utr_ref: "",
  });
  const add = async () => {
    await apiFetch("/banking", { method: "POST", body: JSON.stringify(form) });
    onReload();
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Bank Transaction Reconciliation</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-2 text-xs">
          <Select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}>
            <option value="out">Outgoing INR</option>
            <option value="in">Incoming INR</option>
          </Select>
          <Input type="number" value={form.amount_inr} onChange={(e) => setForm({ ...form, amount_inr: Number(e.target.value) })} className="tabular-nums" />
          <Select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })}>
            <option>IMPS</option><option>UPI</option><option>NEFT</option><option>RTGS</option>
          </Select>
          <Input value={form.bank_label} onChange={(e) => setForm({ ...form, bank_label: e.target.value })} placeholder="Bank label" />
          <Input value={form.utr_ref} onChange={(e) => setForm({ ...form, utr_ref: e.target.value })} placeholder="UTR / Ref" />
          <Button onClick={add}>Log Transaction</Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-muted/50 border border-border rounded-lg p-3">
            Incoming: <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">{fmtINR(banking?.summary?.incoming_inr)}</span>
          </div>
          <div className="bg-muted/50 border border-border rounded-lg p-3">
            Outgoing: <span className="text-rose-600 dark:text-rose-400 font-semibold tabular-nums">{fmtINR(banking?.summary?.outgoing_inr)}</span>
          </div>
          <div className="bg-muted/50 border border-border rounded-lg p-3">
            Unreconciled: <span className="text-amber-600 dark:text-amber-400 font-semibold tabular-nums">{banking?.summary?.unreconciled_count ?? 0}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
