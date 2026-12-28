"""Indian VDA tax and TDS estimation engine (Sections 115BBH & 194S).

All calculations use fixed-precision Python Decimal arithmetic.
Disclaimer: Estimates only for planning and decision support. Consult a qualified
Chartered Accountant for filing under the Income Tax Act, 1961.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP

TWO_DP = Decimal("0.01")


def _q2(val: Decimal) -> Decimal:
    return val.quantize(TWO_DP, rounding=ROUND_HALF_UP)


@dataclass
class TaxConfig:
    vda_tax_rate: Decimal = Decimal("0.30")       # Section 115BBH flat 30%
    surcharge_rate: Decimal = Decimal("0.00")     # Configurable (0%, 10%, 15%, 25%)
    cess_rate: Decimal = Decimal("0.04")          # 4% Health & Education Cess
    tds_rate: Decimal = Decimal("0.01")           # Section 194S 1% TDS
    tds_applicable: bool = True
    allow_fee_deduction: bool = False             # Law disallows fees other than cost of acquisition
    financial_year: str = "2026-27"
    taxpayer_type: str = "individual"             # individual, huf, company, llp


@dataclass
class TaxResult:
    gross_sale_proceeds: Decimal
    cost_of_acquisition: Decimal
    taxable_gain: Decimal
    base_income_tax: Decimal
    surcharge: Decimal
    cess: Decimal
    final_tax_liability: Decimal
    tds_withheld: Decimal
    net_tax_payable_after_tds: Decimal
    estimated_tds_refund: Decimal
    effective_tax_rate_pct: Decimal
    disclaimer: str = (
        "Estimate only under Sections 115BBH (30% + surcharge + 4% cess) & 194S (1% TDS). "
        "Trading/network fees are NOT deductible by default; loss set-off is disallowed. "
        "TDS is a withholding credit, NOT an additional permanent expense. Verify with a CA."
    )


def estimate_vda_tax(
    cost_of_acquisition_inr: Decimal,
    gross_sale_proceeds_inr: Decimal,
    deductible_expenses_inr: Decimal = Decimal("0"),
    config: TaxConfig | None = None,
) -> TaxResult:
    """Calculate Indian VDA tax and TDS separately.

    CRITICAL ACCOUNTING RULES:
    - Only cost of acquisition is deducted from sale consideration unless user explicitly
      overrides `allow_fee_deduction`.
    - Losses result in 0 taxable gain (cannot be set off against other gains).
    - TDS withheld reduces immediate cash flow, and is credited against `final_tax_liability`.
      It is NEVER added on top of income tax as a second permanent expense.
    """
    cfg = config or TaxConfig()

    allowed_extra = deductible_expenses_inr if cfg.allow_fee_deduction else Decimal("0")
    raw_gain = gross_sale_proceeds_inr - cost_of_acquisition_inr - allowed_extra
    taxable_gain = raw_gain if raw_gain > Decimal("0") else Decimal("0")

    base_tax = taxable_gain * cfg.vda_tax_rate
    surcharge = base_tax * cfg.surcharge_rate
    cess = (base_tax + surcharge) * cfg.cess_rate
    final_tax = base_tax + surcharge + cess

    tds_withheld = (
        gross_sale_proceeds_inr * cfg.tds_rate
        if (cfg.tds_applicable and gross_sale_proceeds_inr > Decimal("0"))
        else Decimal("0")
    )

    net_payable = final_tax - tds_withheld
    if net_payable >= Decimal("0"):
        payable_after_tds = net_payable
        estimated_refund = Decimal("0")
    else:
        payable_after_tds = Decimal("0")
        estimated_refund = abs(net_payable)

    effective_rate = (
        (final_tax / taxable_gain * Decimal("100")) if taxable_gain > Decimal("0") else Decimal("0")
    )

    return TaxResult(
        gross_sale_proceeds=_q2(gross_sale_proceeds_inr),
        cost_of_acquisition=_q2(cost_of_acquisition_inr),
        taxable_gain=_q2(taxable_gain),
        base_income_tax=_q2(base_tax),
        surcharge=_q2(surcharge),
        cess=_q2(cess),
        final_tax_liability=_q2(final_tax),
        tds_withheld=_q2(tds_withheld),
        net_tax_payable_after_tds=_q2(payable_after_tds),
        estimated_tds_refund=_q2(estimated_refund),
        effective_tax_rate_pct=_q2(effective_rate),
    )
