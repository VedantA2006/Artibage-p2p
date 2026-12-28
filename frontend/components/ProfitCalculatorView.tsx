"use client";

import { useEffect, useState } from "react";
import { apiFetch, fmtINR, fmtNum } from "@/lib/api";
import { Calculator } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";

const QUICK_CAPITALS = [1000, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];

export default function ProfitCalculatorView({
  defaultBuy = 99.73,
  defaultSell = 104.0,
  defaultCapital = 100000,
}: {
  defaultBuy?: number;
  defaultSell?: number;
  defaultCapital?: number;
}) {
  const [form, setForm] = useState({
    capital_inr: defaultCapital,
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

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      capital_inr: defaultCapital || prev.capital_inr,
      buy_price_inr: defaultBuy || prev.buy_price_inr,
      sell_price_inr: defaultSell || prev.sell_price_inr,
    }));
  }, [defaultCapital, defaultBuy, defaultSell]);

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
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calculator className="w-4 h-4 text-primary" />
              Capital &amp; Monthly Profit Simulator
            </CardTitle>
            <CardDescription className="mt-1">
              Exact Python Decimal profitability engine with Indian VDA tax (Sec 115BBH &amp; 194S).
            </CardDescription>
          </div>
          <Badge label="Target: ₹5,00,000 / mo after-tax" tone="blue" />
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_CAPITALS.map((c) => (
              <Button
                key={c}
                size="sm"
                variant={form.capital_inr === c ? "default" : "outline"}
                onClick={() => runCalc({ capital_inr: c })}
              >
                {c >= 100000 ? `₹${c / 100000}L` : `₹${(c / 1000).toFixed(0)}K`}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-3 text-[13px]">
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
              <label key={f.k} className="block space-y-1.5">
                <span className="text-muted-foreground font-medium block">
                  {f.label}
                </span>
                <Input
                  type="number"
                  step="any"
                  value={(form as any)[f.k]}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      [f.k]: Number(e.target.value),
                    }))
                  }
                  className="tabular-nums"
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded border-input accent-primary h-4 w-4"
                  checked={form.tds_applicable}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, tds_applicable: e.target.checked }))
                  }
                />
                Apply 1% TDS (Sec 194S)
              </label>
              <label className="flex items-center gap-2 text-foreground cursor-pointer">
                <input
                  type="checkbox"
                  className="rounded border-input accent-primary h-4 w-4"
                  checked={form.allow_fee_deduction}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, allow_fee_deduction: e.target.checked }))
                  }
                />
                Allow Fee Deduction (override Sec 115BBH)
              </label>
            </div>
            <Button onClick={() => runCalc()} disabled={loading}>
              {loading ? "Calculating..." : "Run Exact Calculation"}
            </Button>
          </div>

          {err && <p className="text-xs text-destructive">{err}</p>}
        </CardContent>
      </Card>

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Per-Trade Breakdown (Exact Decimal)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-[13px] tabular-nums">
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
                <div
                  key={label}
                  className="flex justify-between gap-2 border-b border-border/60 pb-1.5"
                >
                  <span className="text-muted-foreground">{label}</span>
                  <span className="font-medium text-foreground text-right">{val}</span>
                </div>
              ))}
              <div className="flex justify-between pt-1.5 text-sm font-semibold">
                <span>Est. After-Tax Profit</span>
                <span
                  className={
                    Number(result.per_trade.after_tax_profit_inr) >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }
                >
                  {fmtINR(result.per_trade.after_tax_profit_inr)} ({result.per_trade.net_roi_pct}%)
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Monthly Target Feasibility Scenarios</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    label: "Pessimistic (55%)",
                    val: result.projections.scenarios.pessimistic_monthly_inr,
                    cls: "text-amber-600 dark:text-amber-400",
                  },
                  {
                    label: "Base Case",
                    val: result.projections.scenarios.base_monthly_inr,
                    cls: "text-emerald-600 dark:text-emerald-400",
                  },
                  {
                    label: "Optimistic (125%)",
                    val: result.projections.scenarios.optimistic_monthly_inr,
                    cls: "text-blue-600 dark:text-blue-400",
                  },
                ].map((sc) => (
                  <div
                    key={sc.label}
                    className="bg-muted/50 border border-border rounded-lg p-3 text-center"
                  >
                    <div className="text-[11px] text-muted-foreground uppercase font-medium">
                      {sc.label}
                    </div>
                    <div className={`text-sm font-bold tabular-nums mt-1 ${sc.cls}`}>
                      {fmtINR(sc.val, 0)}
                    </div>
                  </div>
                ))}
              </div>
              <div className="space-y-2.5 text-[13px] tabular-nums">
                {[
                  ["Daily After-Tax Profit", fmtINR(result.projections.daily_after_tax_profit_inr)],
                  ["Weekly After-Tax Profit", fmtINR(result.projections.weekly_after_tax_profit_inr)],
                  ["Annualized Projection", fmtINR(result.projections.annual_after_tax_profit_inr, 0)],
                  ["Monthly Turnover", fmtINR(result.projections.monthly_turnover_inr, 0)],
                  ["Est. Monthly TDS Blocked", fmtINR(result.projections.estimated_monthly_tds_blocked_inr, 0)],
                  ["Est. Bank Transactions / Mo", String(result.projections.estimated_bank_tx_count_monthly)],
                  ["Successful Trades Needed", String(result.projections.required_successful_trades_monthly ?? "N/A")],
                  ["Capital Needed at Current Rotation", result.projections.required_capital_for_target_inr ? fmtINR(result.projections.required_capital_for_target_inr, 0) : "N/A"],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="flex justify-between gap-2 border-b border-border/60 pb-1.5"
                  >
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium text-foreground text-right">{val}</span>
                  </div>
                ))}
              </div>
              <div className="text-[11px] text-amber-800 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg p-2.5">
                {result.projections.disclaimer}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
