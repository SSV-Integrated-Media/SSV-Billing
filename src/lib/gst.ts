import Decimal from 'decimal.js';
import type {
  CalculatedLineItem,
  DocumentTotals,
  LineItemInput,
  SupplyNature,
} from '@/types';

// Configure safe financial rounding (half-up, standard Indian accounting practice)
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;

export function round2(value: Decimal.Value): number {
  return new Decimal(value || 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function isValidGstin(gstin: string): boolean {
  if (!gstin) return false;
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
}

export function isValidPan(pan: string): boolean {
  if (!pan) return false;
  return PAN_REGEX.test(pan.trim().toUpperCase());
}

export function extractStateCodeFromGstin(gstin: string): string | null {
  const cleaned = gstin.trim().toUpperCase();
  if (cleaned.length >= 2 && /^[0-9]{2}/.test(cleaned)) {
    return cleaned.slice(0, 2);
  }
  return null;
}

export function extractPanFromGstin(gstin: string): string | null {
  const cleaned = gstin.trim().toUpperCase();
  if (isValidGstin(cleaned)) {
    return cleaned.slice(2, 12);
  }
  return null;
}

/**
 * Suggests initial supply nature based on supplier state code, place of supply
 * state code, and exemption flags. Users may explicitly override for SEZ/export/LUT.
 */
export function suggestSupplyNature(params: {
  supplierStateCode: string;
  placeOfSupplyCode: string;
  isExport?: boolean;
  isSez?: boolean;
  withLut?: boolean;
  isExempt?: boolean;
}): SupplyNature {
  if (params.isExempt) return 'exempt';
  if (params.isExport || params.placeOfSupplyCode === '96') {
    return params.withLut ? 'export_without_payment' : 'export_with_payment';
  }
  if (params.isSez) {
    return params.withLut ? 'sez_without_payment' : 'sez_with_payment';
  }
  return params.supplierStateCode === params.placeOfSupplyCode
    ? 'intra_state'
    : 'inter_state';
}

export function shouldChargeIgst(supplyNature: SupplyNature): boolean {
  return (
    supplyNature === 'inter_state' ||
    supplyNature === 'export_with_payment' ||
    supplyNature === 'sez_with_payment'
  );
}

export function isZeroTaxSupply(supplyNature: SupplyNature): boolean {
  return (
    supplyNature === 'export_without_payment' ||
    supplyNature === 'sez_without_payment' ||
    supplyNature === 'exempt' ||
    supplyNature === 'nil_rated' ||
    supplyNature === 'non_gst'
  );
}

/**
 * Calculates Indian GST line items and document totals using decimal.js.
 * Supports multiple GST rates per invoice, intra-state CGST+SGST, inter-state IGST,
 * Bill of Supply / Composition / Exempt / Zero-rated supplies, and optional round-off.
 */
export function calculateDocumentTotals(
  rawItems: LineItemInput[],
  supplyNature: SupplyNature,
  options?: {
    enableRoundOff?: boolean;
    isBillOfSupply?: boolean;
  },
): DocumentTotals {
  const enableRoundOff = options?.enableRoundOff ?? true;
  const zeroTax = Boolean(options?.isBillOfSupply) || isZeroTaxSupply(supplyNature);
  const useIgst = shouldChargeIgst(supplyNature);

  let subtotal = new Decimal(0);
  let discountTotal = new Decimal(0);
  let taxableTotal = new Decimal(0);
  let cgstTotal = new Decimal(0);
  let sgstTotal = new Decimal(0);
  let igstTotal = new Decimal(0);

  const items: CalculatedLineItem[] = rawItems.map((item, idx) => {
    const qty = new Decimal(item.quantity || 0);
    const rate = new Decimal(item.rate || 0);
    const lineGross = qty.mul(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    let discAmt: Decimal;
    if (item.discount_amount !== undefined && item.discount_amount > 0 && (!item.discount_percent || item.discount_percent === 0)) {
      discAmt = new Decimal(item.discount_amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    } else {
      const discPct = new Decimal(item.discount_percent || 0);
      discAmt = lineGross.mul(discPct).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    }
    if (discAmt.gt(lineGross)) discAmt = lineGross;

    const taxable = lineGross.minus(discAmt).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const gstRate = zeroTax ? new Decimal(0) : new Decimal(item.gst_rate || 0);

    let cgstRate = new Decimal(0);
    let sgstRate = new Decimal(0);
    let igstRate = new Decimal(0);
    let cgstAmt = new Decimal(0);
    let sgstAmt = new Decimal(0);
    let igstAmt = new Decimal(0);

    if (!zeroTax && gstRate.gt(0)) {
      if (useIgst) {
        igstRate = gstRate;
        igstAmt = taxable.mul(igstRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      } else {
        cgstRate = gstRate.div(2);
        sgstRate = gstRate.div(2);
        cgstAmt = taxable.mul(cgstRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        sgstAmt = taxable.mul(sgstRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      }
    }

    const lineTotal = taxable.plus(cgstAmt).plus(sgstAmt).plus(igstAmt);

    subtotal = subtotal.plus(lineGross);
    discountTotal = discountTotal.plus(discAmt);
    taxableTotal = taxableTotal.plus(taxable);
    cgstTotal = cgstTotal.plus(cgstAmt);
    sgstTotal = sgstTotal.plus(sgstAmt);
    igstTotal = igstTotal.plus(igstAmt);

    return {
      ...item,
      sort_order: item.sort_order ?? idx,
      discount_amount: discAmt.toNumber(),
      taxable_value: taxable.toNumber(),
      cgst_rate: cgstRate.toNumber(),
      cgst_amount: cgstAmt.toNumber(),
      sgst_rate: sgstRate.toNumber(),
      sgst_amount: sgstAmt.toNumber(),
      igst_rate: igstRate.toNumber(),
      igst_amount: igstAmt.toNumber(),
      line_total: lineTotal.toNumber(),
    };
  });

  const totalTax = cgstTotal.plus(sgstTotal).plus(igstTotal);
  const preRoundTotal = taxableTotal.plus(totalTax);
  const grandDecimal = enableRoundOff
    ? preRoundTotal.toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    : preRoundTotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const roundOff = grandDecimal.minus(preRoundTotal).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    subtotal: subtotal.toNumber(),
    discount_total: discountTotal.toNumber(),
    taxable_total: taxableTotal.toNumber(),
    cgst_total: cgstTotal.toNumber(),
    sgst_total: sgstTotal.toNumber(),
    igst_total: igstTotal.toNumber(),
    total_tax: totalTax.toNumber(),
    pre_round_total: preRoundTotal.toNumber(),
    round_off: roundOff.toNumber(),
    grand_total: grandDecimal.toNumber(),
    amount_in_words: numberToIndianWords(grandDecimal.toNumber()),
    items,
  };
}

/**
 * Calculates GST split for an Advance Receipt Voucher.
 * Supports tax-inclusive (standard GST rule when advance is received gross),
 * tax-exclusive, exempt, and non-GST treatments.
 */
export function calculateAdvanceGst(params: {
  amount: number;
  gstRate: number;
  treatment: 'inclusive' | 'exclusive' | 'non_gst' | 'exempt';
  supplyNature: SupplyNature;
}): {
  gross_amount: number;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_tax: number;
} {
  const amt = new Decimal(params.amount || 0);
  const rate = new Decimal(params.gstRate || 0);

  if (
    params.treatment === 'non_gst' ||
    params.treatment === 'exempt' ||
    isZeroTaxSupply(params.supplyNature) ||
    rate.eq(0)
  ) {
    return {
      gross_amount: round2(amt),
      taxable_value: round2(amt),
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: 0,
      total_tax: 0,
    };
  }

  let taxable: Decimal;
  let totalTax: Decimal;
  let gross: Decimal;

  if (params.treatment === 'inclusive') {
    gross = amt.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    taxable = gross.mul(100).div(rate.plus(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    totalTax = gross.minus(taxable).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  } else {
    taxable = amt.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    totalTax = taxable.mul(rate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    gross = taxable.plus(totalTax);
  }

  if (shouldChargeIgst(params.supplyNature)) {
    return {
      gross_amount: gross.toNumber(),
      taxable_value: taxable.toNumber(),
      cgst_amount: 0,
      sgst_amount: 0,
      igst_amount: totalTax.toNumber(),
      total_tax: totalTax.toNumber(),
    };
  }

  const cgst = totalTax.div(2).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const sgst = totalTax.minus(cgst).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  return {
    gross_amount: gross.toNumber(),
    taxable_value: taxable.toNumber(),
    cgst_amount: cgst.toNumber(),
    sgst_amount: sgst.toNumber(),
    igst_amount: 0,
    total_tax: totalTax.toNumber(),
  };
}

/**
 * Computes Indian Financial Year string (1 April to 31 March) for any date.
 */
export function getFinancialYearForDate(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const year = d.getFullYear();
  const month = d.getMonth(); // 0-indexed: April = 3
  const startYear = month >= 3 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

export function getFyDateRange(fy: string): { start: string; end: string } {
  const startYear = Number(fy.split('-')[0]);
  return {
    start: `${startYear}-04-01`,
    end: `${startYear + 1}-03-31`,
  };
}

/**
 * Formats a number in Indian numbering system with ₹ symbol.
 */
export function formatINR(value: number | string | null | undefined, showDecimals = true): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(num);
}

/**
 * Formats INR without symbol (useful for PDF fonts lacking ₹ glyph fallback).
 */
export function formatINRPlain(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateIN(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function convertBelowThousand(n: number): string {
  let out = '';
  if (n >= 100) {
    out += `${ONES[Math.floor(n / 100)]} Hundred `;
    n %= 100;
  }
  if (n >= 20) {
    out += `${TENS[Math.floor(n / 10)]} `;
    n %= 10;
  }
  if (n > 0) {
    out += `${ONES[n]} `;
  }
  return out.trim();
}

export function numberToIndianWords(amount: number): string {
  const dec = new Decimal(amount || 0).abs().toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const rupees = dec.floor().toNumber();
  const paise = dec.minus(rupees).mul(100).round().toNumber();

  if (rupees === 0 && paise === 0) {
    return 'Rupees Zero Only';
  }

  let remaining = rupees;
  const parts: string[] = [];

  const crore = Math.floor(remaining / 10000000);
  if (crore > 0) {
    parts.push(`${convertBelowThousand(crore)} Crore`);
    remaining %= 10000000;
  }
  const lakh = Math.floor(remaining / 100000);
  if (lakh > 0) {
    parts.push(`${convertBelowThousand(lakh)} Lakh`);
    remaining %= 100000;
  }
  const thousand = Math.floor(remaining / 1000);
  if (thousand > 0) {
    parts.push(`${convertBelowThousand(thousand)} Thousand`);
    remaining %= 1000;
  }
  if (remaining > 0) {
    parts.push(convertBelowThousand(remaining));
  }

  let result = `Rupees ${parts.join(' ')}`;
  if (paise > 0) {
    result += ` and ${convertBelowThousand(paise)} Paise`;
  }
  return `${result} Only`;
}

export function toCsvAndDownload(filename: string, rows: Array<Record<string, unknown>>): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
