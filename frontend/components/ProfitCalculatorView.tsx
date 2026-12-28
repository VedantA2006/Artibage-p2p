"use client";

import { useState } from "react";
import { apiFetch, fmtINR, fmtNum } from "@/lib/api";
import { Calculator } from "lucide-react";

const QUICK_CAPITALS = [10000, 25000, 50000, 100000, 200000, 500000, 1000000, 2500000];

export default function ProfitCalculatorView({
  defaultBuy = 99.73,
  defaultSell = 104.0,
}: {
  defaultBuy?: number;
  defaultSell?: number;
}) {
  const [form, setForm] = useState({
    capital_inr: 100000,
    buy_price_inr: defaultBuy,
    sell_price_inr: defaultSell,
    withdrawal_fee_usdt: 0.01,
    deposit_fee_usdt: 0,
    buy_platform_fee_pct: 0,
    sell_platform_fee_pct: 0,
    payment_charge_inr: 0,
    other_charges_inr: 0,
    tds_applicable: true,
    surcharge_rate: 0,
    allow_fee_deduction: false,
    trades_per_day: 2,
    trading_days_per_month: 25,
    success_rate_pct: 85,
    monthly_target_inr: 500000,
  });
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const runCalc = async (override?: Partial<typeof form>) => {
    const payload = { ...form, ...(override || {}) };
    if (override) setForm(payload);
    setLoading(true);
    setErr("");
    try {
      const data = await apiFetch("/calculator/simulate", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setResult(data);
    } catch (e: any) {
      setErr(e.message || "Calculation failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-terminal-accent" />
            <h2 className="text-sm font-semibold tracking-wide uppercase">
              Capital &amp; Monthly Profit Simulator (Decimal Exact)
            </h2>
          </div>
          <span className="text-[11px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
            Target: ₹5,00,000 / mo after-tax
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-4">
          {QUICK_CAPITALS.map((c) => (
            <button
              key={c}
              onClick={() => runCalc({ capital_inr: c })}
              className={`px-2.5 py-1 text-xs rounded border transition ${
                form.capital_inr === c
                  ? "bg-terminal-accent text-white border-blue-400"
                  : "bg-terminal-panel border-terminal-border text-gray-300 hover:border-blue-500"
              }`}
            >
              {c >= 100000 ? `₹${c / 100000}L` : `₹${(c / 1000).toFixed(0)}K`}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          {[
            { k: "capital_inr", label: "Capital (INR)" },
            { k: "buy_price_inr", label: "Buy Price (₹/USDT)" },
            { k: "sell_price_inr", label: "Sell Price (₹/USDT)" },
            { k: "withdrawal_fee_usdt", label: "Withdrawal Fee (USDT)" },
            { k: "payment_charge_inr", label: "Payment Charge (₹)" },
            { k: "trades_per_day", label: "Trades / Day" },
            { k: "trading_days_per_month", label: "Trading Days / Mo" },
            { k: "success_rate_pct", label: "Execution Success (%)" },
          ].map((f) => (
            <label key={f.k} className="block">
              <span className="text-gray-400 block mb-1">{f.label}</span>
              <input
                type="number"
                step="any"
                value={(form as any)[f.k]}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    [f.k]: Number(e.target.value),
                  }))
                }
                className="w-full bg-terminal-panel border border-terminal-border rounded px-2.5 py-1.5 text-gray-100 tabular-nums focus:outline-none focus:border-terminal-accent"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 mt-3 text-xs">
          <label className="flex items-center gap-1.5 text-gray-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.tds_applicable}
              onChange={(e) =>
                setForm((p) => ({ ...p, tds_applicable: e.target.checked }))
              }
            />
            Apply 1% TDS (Sec 194S)
          </label>
          <label className="flex items-center gap-1.5 text-gray-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.allow_fee_deduction}
              onChange={(e) =>
                setForm((p) => ({ ...p, allow_fee_deduction: e.target.checked }))
              }
            />
            Allow Fee Deduction (override Sec 115BBH default)
          </label>
          <button
            onClick={() => runCalc()}
            disabled={loading}
            className="ml-auto px-4 py-1.5 rounded bg-terminal-accent hover:bg-blue-600 text-white font-medium text-xs transition"
          >
            {loading ? "Calculating..." : "Run Exact Calculation"}
          </button>
        </div>

        {err && <p className="mt-2 text-xs text-terminal-red">{err}</p>}
      </div>

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
            <h3 className="text-xs uppercase text-gray-400 font-semibold mb-3">
              Per-Trade Breakdown (Exact Decimal)
            </h3>
            <div className="space-y-1.5 text-xs tabular-nums">
              {[
                ["USDT Purchased", `${fmtNum(result.per_trade.gross_usdt_purchased, 5)} USDT`],
                ["Net USDT Received", `${fmtNum(result.per_trade.net_usdt_received, 5)} USDT`],
                ["Gross Sale Proceeds", fmtINR(result.per_trade.gross_sale_proceeds_inr)],
                ["Gross Spread", `${fmtINR(result.per_trade.gross_spread_per_usdt)} (${result.per_trade.gross_spread_pct}%)`],
                ["Total Charges (incl. crypto fee)", fmtINR(result.per_trade.total_charges_inr)],
                ["Economic Profit (Pre-Tax)", fmtINR(result.per_trade.economic_profit_before_tax_inr)],
                ["Taxable Gain (Sec 115BBH)", fmtINR(result.per_trade.taxable_gain_inr)],
                ["Est. Income Tax + Cess", fmtINR(result.per_trade.estimated_final_tax_inr)],
                ["TDS Withheld (Credit, NOT expense)", fmtINR(result.per_trade.tds_withheld_inr)],
                ["Immediate Bank Receipt", fmtINR(result.per_trade.immediate_bank_receipt_inr)],
                ["Break-Even Sell Price", fmtINR(result.per_trade.break_even_sell_price)],
                ["Max Acceptable Withdrawal Fee", `${fmtNum(result.per_trade.max_acceptable_withdrawal_fee_usdt, 4)} USDT`],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between border-b border-terminal-border/50 pb-1">
                  <span className="text-gray-400">{label}</span>
                  <span className="text-gray-100 font-medium">{val}</span>
                </div>
              ))}
              <div className="flex justify-between pt-1.5 text-sm font-semibold">
                <span>Est. After-Tax Profit</span>
                <span className={Number(result.per_trade.after_tax_profit_inr) >= 0 ? "text-terminal-green" : "text-terminal-red"}>
                  {fmtINR(result.per_trade.after_tax_profit_inr)} ({result.per_trade.net_roi_pct}%)
                </span>
              </div>
            </div>
          </div>

          <div className="bg-terminal-card border border-terminal-border rounded-lg p-4">
            <h3 className="text-xs uppercase text-gray-400 font-semibold mb-3">
              Monthly Target Feasibility Scenarios
            </h3>
            <div className="grid grid-cols-3 gap-2 mb-4">
              {[
                { label: "Pessimistic (55%)", val: result.projections.scenarios.pessimistic_monthly_inr, cls: "text-amber-400" },
                { label: "Base Case", val: result.projections.scenarios.base_monthly_inr, cls: "text-terminal-green" },
                { label: "Optimistic (125%)", val: result.projections.scenarios.optimistic_monthly_inr, cls: "text-blue-400" },
              ].map((sc) => (
                <div key={sc.label} className="bg-terminal-panel border border-terminal-border rounded p-2.5 text-center">
                  <div className="text-[10px] text-gray-400 uppercase">{sc.label}</div>
                  <div className={`text-sm font-bold tabular-nums mt-1 ${sc.cls}`}>{fmtINR(sc.val, 0)}</div>
                </div>
              ))}
            </div>
            <div className="space-y-1.5 text-xs tabular-nums">
              {[
                ["Daily After-Tax Profit", fmtINR(result.projections.daily_after_tax_profit_inr)],
                ["Weekly After-Tax Profit", fmtINR(result.projections.weekly_after_tax_profit_inr)],
                ["Annualized Projection", fmtINR(result.projections.annual_after_tax_profit_inr, 0)],
                ["Monthly Turnover", fmtINR(result.projections.monthly_turnover_inr, 0)],
                ["Est. Monthly TDS Blocked", fmtINR(result.projections.estimated_monthly_tds_blocked_inr, 0)],
                ["Est. Bank Transactions / Mo", String(result.projections.estimated_bank_tx_count_monthly)],
                ["Successful Trades Needed for Target", String(result.projections.required_successful_trades_monthly ?? "N/A")],
                ["Capital Needed at Current Rotation", result.projections.required_capital_for_target_inr ? fmtINR(result.projections.required_capital_for_target_inr, 0) : "N/A"],
              ].map(([label, val]) => (
                <div key={label} className="flex justify-between border-b border-terminal-border/50 pb-1">
                  <span className="text-gray-400">{label}</span>
                  <span className="text-gray-100 font-medium">{val}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/30 rounded p-2">
              {result.projections.disclaimer}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
