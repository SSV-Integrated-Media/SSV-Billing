import { Plus, Trash2 } from 'lucide-react';
import type { LineItemInput, SacCodeRecord, SupplyNature } from '@/types';
import { DEFAULT_GST_RATES, UNITS } from '@/lib/constants';
import { calculateDocumentTotals, formatINR, isZeroTaxSupply, shouldChargeIgst } from '@/lib/gst';
import { Button } from '@/components/ui';

interface Props {
  items: LineItemInput[];
  onChange: (items: LineItemInput[]) => void;
  supplyNature: SupplyNature;
  sacCodes: SacCodeRecord[];
  defaultSac?: string;
  defaultGstRate?: number;
  enableRoundOff?: boolean;
  isBillOfSupply?: boolean;
  readOnly?: boolean;
}

export function LineItemsEditor({
  items,
  onChange,
  supplyNature,
  sacCodes,
  defaultSac = '998314',
  defaultGstRate = 18,
  enableRoundOff = true,
  isBillOfSupply = false,
  readOnly = false,
}: Props) {
  const totals = calculateDocumentTotals(items, supplyNature, { enableRoundOff, isBillOfSupply });
  const zeroTax = isBillOfSupply || isZeroTaxSupply(supplyNature);
  const useIgst = shouldChargeIgst(supplyNature);

  const updateItem = (index: number, patch: Partial<LineItemInput>) => {
    const next = items.map((item, i) => (i === index ? { ...item, ...patch } : item));
    onChange(next);
  };

  const addItem = () => {
    onChange([
      ...items,
      {
        service_name: '',
        description: '',
        sac_code: defaultSac,
        quantity: 1,
        unit: 'Nos',
        rate: 0,
        discount_percent: 0,
        gst_rate: zeroTax ? 0 : defaultGstRate,
      },
    ]);
  };

  const removeItem = (index: number) => {
    if (items.length <= 1) return;
    onChange(items.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto border border-slate-200 rounded-xl">
        <table className="w-full text-xs">
          <thead className="bg-[#0B1F3A] text-white">
            <tr>
              <th className="px-2.5 py-2.5 text-left font-semibold w-8">#</th>
              <th className="px-2.5 py-2.5 text-left font-semibold min-w-[200px]">Service &amp; Description</th>
              <th className="px-2.5 py-2.5 text-left font-semibold w-28">SAC Code</th>
              <th className="px-2.5 py-2.5 text-right font-semibold w-20">Qty</th>
              <th className="px-2.5 py-2.5 text-left font-semibold w-24">Unit</th>
              <th className="px-2.5 py-2.5 text-right font-semibold w-28">Rate (₹)</th>
              <th className="px-2.5 py-2.5 text-right font-semibold w-20">Disc %</th>
              {!zeroTax && <th className="px-2.5 py-2.5 text-right font-semibold w-24">GST %</th>}
              <th className="px-2.5 py-2.5 text-right font-semibold w-28">Taxable</th>
              {!zeroTax && (
                <th className="px-2.5 py-2.5 text-right font-semibold w-28">
                  {useIgst ? 'IGST' : 'CGST + SGST'}
                </th>
              )}
              <th className="px-2.5 py-2.5 text-right font-semibold w-28">Line Total</th>
              {!readOnly && <th className="px-2 py-2.5 w-10" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {items.map((item, idx) => {
              const calc = totals.items[idx];
              return (
                <tr key={idx} className="align-top hover:bg-slate-50/70">
                  <td className="px-2.5 py-2.5 text-slate-400 font-medium">{idx + 1}</td>
                  <td className="px-2.5 py-2">
                    <input
                      type="text"
                      disabled={readOnly}
                      value={item.service_name}
                      onChange={(e) => updateItem(idx, { service_name: e.target.value })}
                      placeholder="Service name (e.g., Web App Development)"
                      className="w-full px-2 py-1 border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB] font-medium"
                    />
                    <input
                      type="text"
                      disabled={readOnly}
                      value={item.description}
                      onChange={(e) => updateItem(idx, { description: e.target.value })}
                      placeholder="Optional description / milestone details"
                      className="w-full px-2 py-1 mt-1 border border-slate-100 rounded-md focus:outline-none focus:border-[#2563EB] text-[11px] text-slate-500"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      list={`sac-list-${idx}`}
                      disabled={readOnly}
                      value={item.sac_code}
                      onChange={(e) => {
                        const val = e.target.value;
                        const match = sacCodes.find((s) => s.code === val);
                        updateItem(idx, {
                          sac_code: val,
                          ...(match && !zeroTax ? { gst_rate: Number(match.default_gst_rate) } : {}),
                        });
                      }}
                      className="w-full px-2 py-1 border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB]"
                      placeholder="998314"
                    />
                    <datalist id={`sac-list-${idx}`}>
                      {sacCodes.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.description}
                        </option>
                      ))}
                    </datalist>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0.001"
                      step="any"
                      disabled={readOnly}
                      value={item.quantity}
                      onChange={(e) => updateItem(idx, { quantity: Number(e.target.value) || 0 })}
                      className="w-full px-2 py-1 text-right border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB] tabular-nums"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      disabled={readOnly}
                      value={item.unit}
                      onChange={(e) => updateItem(idx, { unit: e.target.value })}
                      className="w-full px-1.5 py-1 border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB]"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={readOnly}
                      value={item.rate}
                      onChange={(e) => updateItem(idx, { rate: Number(e.target.value) || 0 })}
                      className="w-full px-2 py-1 text-right border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB] tabular-nums"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      disabled={readOnly}
                      value={item.discount_percent}
                      onChange={(e) => updateItem(idx, { discount_percent: Number(e.target.value) || 0 })}
                      className="w-full px-2 py-1 text-right border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB] tabular-nums"
                    />
                  </td>
                  {!zeroTax && (
                    <td className="px-2 py-2">
                      <select
                        disabled={readOnly}
                        value={item.gst_rate}
                        onChange={(e) => updateItem(idx, { gst_rate: Number(e.target.value) })}
                        className="w-full px-1.5 py-1 text-right border border-slate-200 rounded-md focus:outline-none focus:border-[#2563EB]"
                      >
                        {DEFAULT_GST_RATES.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                  <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-700 font-medium">
                    {formatINR(calc.taxable_value)}
                  </td>
                  {!zeroTax && (
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-600">
                      {useIgst ? (
                        <span>{formatINR(calc.igst_amount)}</span>
                      ) : (
                        <div className="leading-tight">
                          <div>{formatINR(calc.cgst_amount)}</div>
                          <div className="text-[10px] text-slate-400">{formatINR(calc.sgst_amount)}</div>
                        </div>
                      )}
                    </td>
                  )}
                  <td className="px-2.5 py-2.5 text-right tabular-nums font-bold text-[#0B1F3A]">
                    {formatINR(calc.line_total)}
                  </td>
                  {!readOnly && (
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        disabled={items.length <= 1}
                        className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                        title="Remove line item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div>
          {!readOnly && (
            <Button type="button" variant="outline" size="sm" onClick={addItem}>
              <Plus className="w-3.5 h-3.5" /> Add Service Line
            </Button>
          )}
          <div className="mt-3 p-3 rounded-lg bg-[#F4F7FB] border border-slate-200 max-w-md">
            <p className="text-[10px] uppercase tracking-wider font-bold text-[#0891B2]">Amount in Words</p>
            <p className="text-xs font-medium text-[#0B1F3A] mt-0.5">{totals.amount_in_words}</p>
          </div>
        </div>

        <div className="w-full lg:w-80 bg-[#F4F7FB] border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium">{formatINR(totals.subtotal)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Discount</span>
            <span className="tabular-nums text-red-600">- {formatINR(totals.discount_total)}</span>
          </div>
          <div className="flex justify-between text-[#0B1F3A] font-semibold border-t border-slate-200 pt-2">
            <span>Taxable Value</span>
            <span className="tabular-nums">{formatINR(totals.taxable_total)}</span>
          </div>
          {!zeroTax &&
            (useIgst ? (
              <div className="flex justify-between text-slate-600">
                <span>IGST</span>
                <span className="tabular-nums">{formatINR(totals.igst_total)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>CGST</span>
                  <span className="tabular-nums">{formatINR(totals.cgst_total)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>SGST</span>
                  <span className="tabular-nums">{formatINR(totals.sgst_total)}</span>
                </div>
              </>
            ))}
          <div className="flex justify-between text-slate-500">
            <span>Round Off</span>
            <span className="tabular-nums">{formatINR(totals.round_off)}</span>
          </div>
          <div className="flex justify-between items-center bg-[#0B1F3A] text-white px-3 py-2.5 rounded-lg mt-2">
            <span className="font-bold text-xs uppercase tracking-wide">Grand Total</span>
            <span className="text-base font-extrabold tabular-nums">{formatINR(totals.grand_total)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
