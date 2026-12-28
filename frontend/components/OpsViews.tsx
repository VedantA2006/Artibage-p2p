"use client";

import { useState } from "react";
import { API_BASE, apiFetch, fmtAge, fmtINR, fmtIST, fmtNum } from "@/lib/api";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export function Badge({ label, tone = "gray" }: { label: string; tone?: string }) {
  const map: Record<string, string> = {
    green: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    red: "bg-red-500/15 text-red-300 border-red-500/30",
    blue: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    gray: "bg-gray-500/15 text-gray-300 border-gray-500/30",
  };
  return (
    <span className={`px-1.5 py-0.5 text-[10px] font-medium rounded border uppercase ${map[tone] || map.gray}`}>
      {label}
    </span>
  );
}

export function NetworksView({ networks, onReload }: { networks: any[]; onReload: () => void }) {
  const [buyEx, setBuyEx] = useState("binance");
  const [sellEx, setSellEx] = useState("bybit");
  const [compare, setCompare] = useState<any>(null);

  const runCompare = async () => {
    const data = await apiFetch(`/networks/compare?buy_exchange=${buyEx}&sell_exchange=${sellEx}&usdt_price_inr=100&usdt_qty=1000`);
    setCompare(data);
  };

  return (
    <div className="space-y-4">
      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <h2 className="text-sm font-semibold uppercase">Network Compatibility Optimizer</h2>
          <select value={buyEx} onChange={(e) => setBuyEx(e.target.value)} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1 text-xs">
            {["binance", "bybit", "coindcx", "bitget", "kucoin", "okx", "redotpay"].map((x) => (
              <option key={x} value={x}>Buy: {x.toUpperCase()}</option>
            ))}
          </select>
          <select value={sellEx} onChange={(e) => setSellEx(e.target.value)} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1 text-xs">
            {["binance", "bybit", "coindcx", "bitget", "kucoin", "okx", "redotpay"].map((x) => (
              <option key={x} value={x}>Sell: {x.toUpperCase()}</option>
            ))}
          </select>
          <button onClick={runCompare} className="px-3 py-1 bg-terminal-accent text-white rounded text-xs">Compare Compatible</button>
          <button onClick={onReload} className="px-3 py-1 bg-terminal-panel border border-terminal-border rounded text-xs">Reload</button>
        </div>
        {compare && (
          <div className="mb-3 p-2.5 bg-terminal-panel border border-terminal-border rounded text-xs">
            <span className="text-gray-400">Compatible networks for {compare.buy_exchange.toUpperCase()} → {compare.sell_exchange.toUpperCase()}: </span>
            <span className="text-terminal-green font-semibold">{compare.compatible_count}</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {compare.options.map((o: any) => (
                <div key={o.network} className="px-2.5 py-1.5 rounded bg-terminal-card border border-terminal-border tabular-nums">
                  <span className="font-semibold text-blue-300">{o.network}</span> · {o.total_fee_usdt} USDT ({fmtINR(o.estimated_cost_inr)}) · ~{o.estimated_minutes}m
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
              <tr>
                <th className="py-2 px-2">Exchange</th>
                <th className="py-2 px-2">Network</th>
                <th className="py-2 px-2">WD Fee (USDT)</th>
                <th className="py-2 px-2">Min WD</th>
                <th className="py-2 px-2">Est. Time</th>
                <th className="py-2 px-2">Source</th>
              </tr>
            </thead>
            <tbody>
              {networks.map((n) => (
                <tr key={n.id} className="border-b border-terminal-border/40 hover:bg-white/5">
                  <td className="py-1.5 px-2 uppercase font-medium">{n.exchange_code}</td>
                  <td className="py-1.5 px-2 text-blue-300">{n.network}</td>
                  <td className="py-1.5 px-2">{n.withdrawal_fee}</td>
                  <td className="py-1.5 px-2">{n.min_withdrawal}</td>
                  <td className="py-1.5 px-2">{n.estimated_minutes} min</td>
                  <td className="py-1.5 px-2">
                    <Badge label={n.source === "live_api" ? "LIVE" : "ESTIMATED"} tone={n.source === "live_api" ? "green" : "amber"} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function MerchantsView({ merchants }: { merchants: any[] }) {
  return (
    <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold uppercase">Merchant Intelligence ({merchants.length})</h2>
        <span className="text-[11px] text-amber-300">Warning: High completion rate does not guarantee safety against bank freezes or chargebacks.</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left tabular-nums">
          <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
            <tr>
              <th className="py-2 px-2">Exchange</th>
              <th className="py-2 px-2">Merchant</th>
              <th className="py-2 px-2">Verified</th>
              <th className="py-2 px-2">Orders</th>
              <th className="py-2 px-2">Completion</th>
              <th className="py-2 px-2">Last Price</th>
              <th className="py-2 px-2">Observations</th>
              <th className="py-2 px-2">Risk Flags</th>
            </tr>
          </thead>
          <tbody>
            {merchants.map((m) => (
              <tr key={m.id} className="border-b border-terminal-border/40 hover:bg-white/5">
                <td className="py-1.5 px-2 uppercase">{m.exchange_code}</td>
                <td className="py-1.5 px-2 font-medium">{m.merchant_name}</td>
                <td className="py-1.5 px-2">{m.is_verified ? <Badge label="Verified" tone="green" /> : <Badge label="Standard" tone="gray" />}</td>
                <td className="py-1.5 px-2">{m.completed_orders}</td>
                <td className="py-1.5 px-2">{m.completion_rate}%</td>
                <td className="py-1.5 px-2">{fmtINR(m.avg_price_inr)}</td>
                <td className="py-1.5 px-2">{m.observations}</td>
                <td className="py-1.5 px-2 text-amber-300 text-[11px]">{m.warnings?.join(", ") || "OK"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PortfolioView({ portfolio, onReload }: { portfolio: any; onReload: () => void }) {
  const [form, setForm] = useState({ account_type: "bank", label: "HDFC Operating", exchange_code: "", asset: "INR", balance: "100000" });
  const add = async () => {
    await apiFetch("/portfolio", { method: "POST", body: JSON.stringify(form) });
    onReload();
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
          <div className="text-[11px] text-gray-400 uppercase">Total INR Capital</div>
          <div className="text-lg font-bold tabular-nums text-terminal-green">{fmtINR(portfolio?.summary?.total_inr)}</div>
        </div>
        <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
          <div className="text-[11px] text-gray-400 uppercase">Total USDT Inventory</div>
          <div className="text-lg font-bold tabular-nums text-blue-300">{fmtNum(portfolio?.summary?.total_usdt)} USDT</div>
        </div>
        <div className="bg-terminal-card border border-terminal-border rounded-lg p-3">
          <div className="text-[11px] text-gray-400 uppercase">TDS Receivable</div>
          <div className="text-lg font-bold tabular-nums text-amber-300">{fmtINR(portfolio?.summary?.total_tds_receivable_inr)}</div>
        </div>
      </div>

      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
        <h3 className="text-xs font-semibold uppercase mb-2">Add Balance Entry (Manual)</h3>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
          <select value={form.account_type} onChange={(e) => setForm({ ...form, account_type: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
            <option value="bank">Bank</option>
            <option value="exchange">Exchange</option>
            <option value="wallet">Wallet</option>
            <option value="tds_receivable">TDS Receivable</option>
          </select>
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Account label" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <input value={form.exchange_code} onChange={(e) => setForm({ ...form, exchange_code: e.target.value })} placeholder="Exchange (opt)" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <select value={form.asset} onChange={(e) => setForm({ ...form, asset: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
            <option value="INR">INR</option>
            <option value="USDT">USDT</option>
            <option value="USDC">USDC</option>
          </select>
          <input value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value })} placeholder="Balance" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5 tabular-nums" />
          <button onClick={add} className="bg-terminal-accent text-white rounded px-3 py-1.5 font-medium">Add Balance</button>
        </div>

        <table className="w-full text-xs text-left mt-4 tabular-nums">
          <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
            <tr><th className="py-2">Type</th><th className="py-2">Label</th><th className="py-2">Exchange</th><th className="py-2">Asset</th><th className="py-2">Balance</th><th className="py-2">Source</th></tr>
          </thead>
          <tbody>
            {(portfolio?.items || []).map((b: any) => (
              <tr key={b.id} className="border-b border-terminal-border/40">
                <td className="py-1.5 uppercase">{b.account_type}</td>
                <td className="py-1.5 font-medium">{b.label}</td>
                <td className="py-1.5 uppercase">{b.exchange_code || "—"}</td>
                <td className="py-1.5">{b.asset}</td>
                <td className="py-1.5">{b.asset === "INR" ? fmtINR(b.balance) : fmtNum(b.balance)}</td>
                <td className="py-1.5"><Badge label={b.source} tone="gray" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AnalyticsView({ history }: { history: any }) {
  const chartData = (history?.snapshots || [])
    .filter((s: any) => s.best_buy_price)
    .map((s: any) => ({
      time: fmtIST(s.recorded_at),
      exchange: s.exchange_code.toUpperCase(),
      buy: Number(s.best_buy_price),
      sell: Number(s.best_sell_price || s.best_buy_price),
    }));

  return (
    <div className="space-y-4">
      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
        <h2 className="text-sm font-semibold uppercase mb-3">
          Observed Historical Price Snapshots ({chartData.length} real records)
        </h2>
        {chartData.length === 0 ? (
          <p className="text-xs text-gray-400">No historical data collected yet. Keep the terminal running to build real historical records (zero fake data).</p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2b40" />
                <XAxis dataKey="time" tick={{ fill: "#9ca3af", fontSize: 10 }} />
                <YAxis domain={["auto", "auto"]} tick={{ fill: "#9ca3af", fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: "#111827", border: "1px solid #1f2b40", fontSize: "12px" }} />
                <Line type="monotone" dataKey="buy" stroke="#10b981" name="Best Buy (INR)" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="sell" stroke="#3b82f6" name="Best Sell (INR)" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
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
    <div className="space-y-4">
      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold uppercase">Trade Journal ({journal.length} entries)</h2>
          <a href={`${API_BASE}/journal/export/csv`} className="px-3 py-1 bg-terminal-panel border border-terminal-border hover:border-blue-500 rounded text-xs">
            Export CSV
          </a>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs mb-4">
          <select value={form.ledger_type} onChange={(e) => setForm({ ...form, ledger_type: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
            <option value="real">Real Trade</option>
            <option value="simulated">Simulated Trade</option>
          </select>
          <input value={form.buy_exchange} onChange={(e) => setForm({ ...form, buy_exchange: e.target.value })} placeholder="Buy Ex" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <input value={form.sell_exchange} onChange={(e) => setForm({ ...form, sell_exchange: e.target.value })} placeholder="Sell Ex" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <input type="number" step="any" value={form.buy_rate_inr} onChange={(e) => setForm({ ...form, buy_rate_inr: Number(e.target.value) })} placeholder="Buy Rate" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5 tabular-nums" />
          <input type="number" step="any" value={form.sell_rate_inr} onChange={(e) => setForm({ ...form, sell_rate_inr: Number(e.target.value) })} placeholder="Sell Rate" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5 tabular-nums" />
          <input type="number" step="any" value={form.usdt_qty} onChange={(e) => setForm({ ...form, usdt_qty: Number(e.target.value) })} placeholder="USDT Qty" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5 tabular-nums" />
          <input value={form.network} onChange={(e) => setForm({ ...form, network: e.target.value })} placeholder="Network" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <input type="number" step="any" value={form.transfer_fee_usdt} onChange={(e) => setForm({ ...form, transfer_fee_usdt: Number(e.target.value) })} placeholder="Fee USDT" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5 tabular-nums" />
          <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes / Ref" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <button onClick={add} className="bg-terminal-accent text-white rounded px-3 py-1.5 font-medium">Record Trade</button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left tabular-nums">
            <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
              <tr>
                <th className="py-2 px-1">UID</th>
                <th className="py-2 px-1">Ledger</th>
                <th className="py-2 px-1">Route</th>
                <th className="py-2 px-1">Buy / Sell</th>
                <th className="py-2 px-1">USDT</th>
                <th className="py-2 px-1">Econ Profit</th>
                <th className="py-2 px-1">Est Tax</th>
                <th className="py-2 px-1">TDS</th>
                <th className="py-2 px-1">After-Tax</th>
              </tr>
            </thead>
            <tbody>
              {journal.map((t) => (
                <tr key={t.id} className="border-b border-terminal-border/40">
                  <td className="py-1.5 px-1 font-mono text-[11px]">{t.trade_uid}</td>
                  <td className="py-1.5 px-1"><Badge label={t.ledger_type} tone={t.ledger_type === "real" ? "green" : "blue"} /></td>
                  <td className="py-1.5 px-1 uppercase">{t.buy_exchange} → {t.sell_exchange}</td>
                  <td className="py-1.5 px-1">{fmtINR(t.buy_rate_inr)} / {fmtINR(t.sell_rate_inr)}</td>
                  <td className="py-1.5 px-1">{fmtNum(t.usdt_qty)}</td>
                  <td className="py-1.5 px-1">{fmtINR(t.economic_profit_inr)}</td>
                  <td className="py-1.5 px-1 text-amber-300">{fmtINR(t.estimated_tax_inr)}</td>
                  <td className="py-1.5 px-1 text-blue-300">{fmtINR(t.tds_withheld_inr)}</td>
                  <td className={`py-1.5 px-1 font-semibold ${Number(t.after_tax_profit_inr) >= 0 ? "text-terminal-green" : "text-terminal-red"}`}>{fmtINR(t.after_tax_profit_inr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ExchangesView({ exchanges }: { exchanges: any[] }) {
  return (
    <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
      <h2 className="text-sm font-semibold uppercase mb-3">API Integration Registry ({exchanges.length} platforms)</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="text-[10px] uppercase text-gray-400 border-b border-terminal-border">
            <tr>
              <th className="py-2 px-2">Platform</th>
              <th className="py-2 px-2">Status</th>
              <th className="py-2 px-2">FIU Status</th>
              <th className="py-2 px-2">API Type</th>
              <th className="py-2 px-2">Ads</th>
              <th className="py-2 px-2">Latency</th>
              <th className="py-2 px-2">Notes / Limitations</th>
            </tr>
          </thead>
          <tbody>
            {exchanges.map((e) => (
              <tr key={e.code} className="border-b border-terminal-border/40 hover:bg-white/5">
                <td className="py-2 px-2 font-medium">{e.name}</td>
                <td className="py-2 px-2">
                  <Badge
                    label={e.status}
                    tone={e.status === "connected" ? "green" : e.status === "auth_required" ? "amber" : e.status === "error" ? "red" : "gray"}
                  />
                </td>
                <td className="py-2 px-2 text-gray-300">{e.fiu_registered}</td>
                <td className="py-2 px-2 font-mono text-[11px]">{e.p2p_api_type}</td>
                <td className="py-2 px-2 tabular-nums">{e.ads_collected_last}</td>
                <td className="py-2 px-2 tabular-nums">{e.last_latency_ms ? `${e.last_latency_ms}ms` : "—"}</td>
                <td className="py-2 px-2 text-gray-400 max-w-md">{e.limitations}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function TaxView({ tax }: { tax: any }) {
  if (!tax) return null;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Taxable Gain (FY 26-27)", val: fmtINR(tax.taxable_gain_inr), cls: "text-gray-100" },
          { label: "Est. Tax Liability", val: fmtINR(tax.estimated_tax_liability_inr), cls: "text-amber-300" },
          { label: "TDS Withheld (Credit)", val: fmtINR(tax.tds_withheld_inr), cls: "text-blue-300" },
          { label: "Additional Payable", val: fmtINR(tax.additional_tax_payable_inr), cls: "text-terminal-red" },
        ].map((k) => (
          <div key={k.label} className="bg-terminal-card border border-terminal-border rounded-lg p-3">
            <div className="text-[11px] text-gray-400 uppercase">{k.label}</div>
            <div className={`text-lg font-bold tabular-nums mt-1 ${k.cls}`}>{k.val}</div>
          </div>
        ))}
      </div>
      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4 text-xs space-y-2">
        <h3 className="uppercase font-semibold text-gray-200">Indian VDA Tax Framework (Official Defaults)</h3>
        <p><span className="text-gray-400">Section 115BBH:</span> {tax.rules.section_115bbh_rate}</p>
        <p><span className="text-gray-400">Section 194S:</span> {tax.rules.section_194s_tds_rate}</p>
        <p><span className="text-gray-400">Fee Deduction:</span> {tax.rules.fee_deduction}</p>
        <p><span className="text-gray-400">Loss Set-off:</span> {tax.rules.loss_set_off}</p>
        <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded text-amber-200 mt-2">
          {tax.disclaimer}
        </div>
      </div>
    </div>
  );
}

export function LogsView({ logs }: { logs: any[] }) {
  return (
    <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
      <h2 className="text-sm font-semibold uppercase mb-3">System Logs (Secrets Redacted)</h2>
      <div className="space-y-1 font-mono text-[11px] max-h-[600px] overflow-y-auto">
        {logs.map((l) => (
          <div key={l.id} className="flex gap-3 border-b border-terminal-border/30 py-1">
            <span className="text-gray-500 shrink-0">{fmtIST(l.created_at)}</span>
            <span className={l.level === "ERROR" ? "text-terminal-red" : "text-terminal-green"}>{l.level}</span>
            <span className="text-blue-300 shrink-0">{l.component}</span>
            <span className="text-gray-300 break-all">{l.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AlertsView({ alerts, onReload }: { alerts: any; onReload: () => void }) {
  const [form, setForm] = useState({ name: "High Spread Alert", condition_type: "net_profit_gt", threshold: "500", exchange_filter: "" });
  const createRule = async () => {
    await apiFetch("/alerts/rules", { method: "POST", body: JSON.stringify(form) });
    onReload();
  };
  return (
    <div className="space-y-4">
      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
        <h2 className="text-sm font-semibold uppercase mb-3">Alert Rules</h2>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs mb-3">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Rule name" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <select value={form.condition_type} onChange={(e) => setForm({ ...form, condition_type: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
            <option value="net_profit_gt">After-Tax Profit &gt;</option>
            <option value="roi_gt">Net ROI % &gt;</option>
            <option value="buy_price_lt">Buy Price &lt;</option>
            <option value="sell_price_gt">Sell Price &gt;</option>
          </select>
          <input value={form.threshold} onChange={(e) => setForm({ ...form, threshold: e.target.value })} placeholder="Threshold" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5 tabular-nums" />
          <input value={form.exchange_filter} onChange={(e) => setForm({ ...form, exchange_filter: e.target.value })} placeholder="Route filter (opt)" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <button onClick={createRule} className="bg-terminal-accent text-white rounded px-3 py-1.5">Create Rule</button>
        </div>
        <div className="text-xs text-gray-400">Active Rules: {(alerts?.rules || []).length} · Triggered History: {(alerts?.history || []).length}</div>
      </div>
    </div>
  );
}

export function BankingView({ banking, onReload }: { banking: any; onReload: () => void }) {
  const [form, setForm] = useState({ direction: "out", amount_inr: 100000, payment_method: "IMPS", bank_label: "Primary Bank", utr_ref: "" });
  const add = async () => {
    await apiFetch("/banking", { method: "POST", body: JSON.stringify(form) });
    onReload();
  };
  return (
    <div className="space-y-4">
      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
        <h2 className="text-sm font-semibold uppercase mb-3">Bank Transaction Reconciliation</h2>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2 text-xs mb-4">
          <select value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
            <option value="out">Outgoing INR</option>
            <option value="in">Incoming INR</option>
          </select>
          <input type="number" value={form.amount_inr} onChange={(e) => setForm({ ...form, amount_inr: Number(e.target.value) })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5 tabular-nums" />
          <select value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5">
            <option>IMPS</option><option>UPI</option><option>NEFT</option><option>RTGS</option>
          </select>
          <input value={form.bank_label} onChange={(e) => setForm({ ...form, bank_label: e.target.value })} placeholder="Bank label" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <input value={form.utr_ref} onChange={(e) => setForm({ ...form, utr_ref: e.target.value })} placeholder="UTR / Ref" className="bg-terminal-panel border border-terminal-border rounded px-2 py-1.5" />
          <button onClick={add} className="bg-terminal-accent text-white rounded px-3 py-1.5">Log Transaction</button>
        </div>
        <div className="grid grid-cols-3 gap-3 text-xs mb-3">
          <div className="bg-terminal-panel border border-terminal-border rounded p-2">Incoming: <span className="text-terminal-green font-semibold">{fmtINR(banking?.summary?.incoming_inr)}</span></div>
          <div className="bg-terminal-panel border border-terminal-border rounded p-2">Outgoing: <span className="text-terminal-red font-semibold">{fmtINR(banking?.summary?.outgoing_inr)}</span></div>
          <div className="bg-terminal-panel border border-terminal-border rounded p-2">Unreconciled: <span className="text-amber-300 font-semibold">{banking?.summary?.unreconciled_count ?? 0}</span></div>
        </div>
      </div>
    </div>
  );
}
