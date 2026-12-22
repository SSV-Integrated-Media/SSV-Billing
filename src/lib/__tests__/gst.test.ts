import { describe, expect, it } from 'vitest';
import {
  calculateAdvanceGst,
  calculateDocumentTotals,
  extractPanFromGstin,
  extractStateCodeFromGstin,
  getFinancialYearForDate,
  getFyDateRange,
  isValidGstin,
  isValidPan,
  numberToIndianWords,
  suggestSupplyNature,
} from '../gst';

describe('Indian GST Calculation Engine', () => {
  it('calculates intra-state CGST + SGST accurately with discount', () => {
    const res = calculateDocumentTotals(
      [
        {
          service_name: 'Custom Web App Development',
          description: '',
          sac_code: '998314',
          quantity: 1,
          unit: 'Projects',
          rate: 100000,
          discount_percent: 10,
          gst_rate: 18,
        },
      ],
      'intra_state',
      { enableRoundOff: true },
    );

    expect(res.subtotal).toBe(100000);
    expect(res.discount_total).toBe(10000);
    expect(res.taxable_total).toBe(90000);
    expect(res.cgst_total).toBe(8100);
    expect(res.sgst_total).toBe(8100);
    expect(res.igst_total).toBe(0);
    expect(res.grand_total).toBe(106200);
    expect(res.round_off).toBe(0);
  });

  it('calculates inter-state IGST accurately', () => {
    const res = calculateDocumentTotals(
      [
        {
          service_name: 'SaaS Platform Architecture',
          description: '',
          sac_code: '998314',
          quantity: 2,
          unit: 'Months',
          rate: 50000,
          discount_percent: 0,
          gst_rate: 18,
        },
      ],
      'inter_state',
    );

    expect(res.taxable_total).toBe(100000);
    expect(res.cgst_total).toBe(0);
    expect(res.sgst_total).toBe(0);
    expect(res.igst_total).toBe(18000);
    expect(res.grand_total).toBe(118000);
  });

  it('supports multiple GST tax slabs in one invoice without floating-point drift', () => {
    const res = calculateDocumentTotals(
      [
        {
          service_name: 'Service A (18%)',
          description: '',
          sac_code: '998314',
          quantity: 1,
          unit: 'Nos',
          rate: 333.33,
          discount_percent: 0,
          gst_rate: 18,
        },
        {
          service_name: 'Service B (5%)',
          description: '',
          sac_code: '998319',
          quantity: 3,
          unit: 'Nos',
          rate: 100.1,
          discount_percent: 0,
          gst_rate: 5,
        },
      ],
      'intra_state',
      { enableRoundOff: false },
    );

    expect(res.taxable_total).toBe(633.63);
    expect(res.items[0].cgst_amount).toBe(30);
    expect(res.items[0].sgst_amount).toBe(30);
    expect(res.items[1].cgst_amount).toBe(7.51);
    expect(res.items[1].sgst_amount).toBe(7.51);
    expect(res.cgst_total).toBe(37.51);
    expect(res.sgst_total).toBe(37.51);
    expect(res.grand_total).toBe(708.65);
  });

  it('charges zero tax for Bill of Supply and exempt/LUT supplies', () => {
    const bos = calculateDocumentTotals(
      [
        {
          service_name: 'Consulting',
          description: '',
          sac_code: '998311',
          quantity: 1,
          unit: 'Nos',
          rate: 25000,
          discount_percent: 0,
          gst_rate: 18,
        },
      ],
      'intra_state',
      { isBillOfSupply: true },
    );
    expect(bos.total_tax).toBe(0);
    expect(bos.grand_total).toBe(25000);

    const exportLut = calculateDocumentTotals(
      [
        {
          service_name: 'Export Software',
          description: '',
          sac_code: '998314',
          quantity: 1,
          unit: 'Projects',
          rate: 200000,
          discount_percent: 0,
          gst_rate: 18,
        },
      ],
      'export_without_payment',
    );
    expect(exportLut.total_tax).toBe(0);
    expect(exportLut.grand_total).toBe(200000);
  });

  it('calculates GST advance receipt splits (inclusive & exclusive)', () => {
    const inc = calculateAdvanceGst({
      amount: 11800,
      gstRate: 18,
      treatment: 'inclusive',
      supplyNature: 'intra_state',
    });
    expect(inc.gross_amount).toBe(11800);
    expect(inc.taxable_value).toBe(10000);
    expect(inc.cgst_amount).toBe(900);
    expect(inc.sgst_amount).toBe(900);

    const exc = calculateAdvanceGst({
      amount: 50000,
      gstRate: 18,
      treatment: 'exclusive',
      supplyNature: 'inter_state',
    });
    expect(exc.gross_amount).toBe(59000);
    expect(exc.taxable_value).toBe(50000);
    expect(exc.igst_amount).toBe(9000);
    expect(exc.cgst_amount).toBe(0);
  });

  it('applies Indian Financial Year boundaries (1 April to 31 March)', () => {
    expect(getFinancialYearForDate('2026-03-31')).toBe('2025-26');
    expect(getFinancialYearForDate('2026-04-01')).toBe('2026-27');
    expect(getFinancialYearForDate('2026-12-22')).toBe('2026-27');
    expect(getFyDateRange('2026-27')).toEqual({ start: '2026-04-01', end: '2027-03-31' });
  });

  it('formats Indian currency amount in words properly', () => {
    expect(numberToIndianWords(0)).toBe('Rupees Zero Only');
    expect(numberToIndianWords(1234567)).toBe(
      'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven Only',
    );
    expect(numberToIndianWords(105.5)).toBe('Rupees One Hundred Five and Fifty Paise Only');
  });

  it('validates GSTIN / PAN formats and extracts metadata', () => {
    expect(isValidGstin('36AABCU9603R1ZM')).toBe(true);
    expect(isValidGstin('INVALIDGSTIN')).toBe(false);
    expect(extractStateCodeFromGstin('36AABCU9603R1ZM')).toBe('36');
    expect(extractPanFromGstin('36AABCU9603R1ZM')).toBe('AABCU9603R');
    expect(isValidPan('AABCU9603R')).toBe(true);
    expect(isValidPan('12345ABCDE')).toBe(false);
  });

  it('suggests supply nature considering PoS, export, SEZ, LUT & exempt rules', () => {
    expect(suggestSupplyNature({ supplierStateCode: '36', placeOfSupplyCode: '36' })).toBe('intra_state');
    expect(suggestSupplyNature({ supplierStateCode: '36', placeOfSupplyCode: '27' })).toBe('inter_state');
    expect(suggestSupplyNature({ supplierStateCode: '36', placeOfSupplyCode: '96', withLut: true })).toBe('export_without_payment');
    expect(suggestSupplyNature({ supplierStateCode: '36', placeOfSupplyCode: '36', isSez: true, withLut: false })).toBe('sez_with_payment');
    expect(suggestSupplyNature({ supplierStateCode: '36', placeOfSupplyCode: '36', isExempt: true })).toBe('exempt');
  });
});
