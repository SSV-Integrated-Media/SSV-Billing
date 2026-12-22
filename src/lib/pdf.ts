import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AdvanceReceipt,
  CalculatedLineItem,
  Client,
  CompanySettings,
  CreditDebitNote,
  Invoice,
  Payment,
  ProformaInvoice,
  Quotation,
} from '@/types';
import { formatDateIN, formatINRPlain, numberToIndianWords, shouldChargeIgst } from '@/lib/gst';

// Clean classic bordered bill palette (matching reference GST template)
const INK: [number, number, number] = [20, 20, 20];
const MUTED: [number, number, number] = [90, 96, 106];
const BORDER: [number, number, number] = [150, 158, 168];
const HEADER_FILL: [number, number, number] = [238, 240, 243];
const NAVY: [number, number, number] = [11, 31, 58];
const PAGE_MARGIN = 12;
const LINE_W = 0.25;

/**
 * Deduplicates city/state/pincode/India lines if they already appear in the street address block.
 */
function buildCleanAddressLines(params: {
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  includeCountry?: boolean;
}): string[] {
  const raw = (params.address || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const fullLower = raw.join(' ').toLowerCase();

  const out = [...raw];
  const city = (params.city || '').trim();
  const state = (params.state || '').trim();
  const pin = (params.pincode || '').trim();

  const hasCity = city ? fullLower.includes(city.toLowerCase()) : true;
  const hasState = state ? fullLower.includes(state.toLowerCase()) : true;
  const hasPin = pin ? fullLower.includes(pin.toLowerCase()) : true;

  if (!hasCity) out.push(city);
  if (!hasState || !hasPin) {
    const parts = [
      !hasPin ? pin : '',
      !hasState ? state : '',
    ].filter(Boolean);
    if (parts.length) out.push(parts.join(' '));
  }
  if (params.includeCountry !== false && !out.join(' ').toLowerCase().includes('india')) {
    out.push('India');
  }
  return out;
}

function formatDateSlash(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function getImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

function addImageFit(
  doc: jsPDF,
  dataUrl: string | undefined,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  align: 'left' | 'center' = 'center',
) {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return;
  try {
    const props = doc.getImageProperties(dataUrl);
    const ratio = props.width / props.height;
    let drawW = boxW;
    let drawH = boxW / ratio;
    if (drawH > boxH) {
      drawH = boxH;
      drawW = boxH * ratio;
    }
    const x = align === 'center' ? boxX + (boxW - drawW) / 2 : boxX;
    const y = boxY + (boxH - drawH) / 2;
    doc.addImage(dataUrl, getImageFormat(dataUrl), x, y, drawW, drawH);
  } catch {
    // Ignore malformed image data gracefully
  }
}

function resolveBranding(snap: Partial<CompanySettings>, live: Partial<CompanySettings>) {
  return {
    ...live,
    ...snap,
    logo_data_url: snap.logo_data_url || live.logo_data_url || '',
    signature_data_url: snap.signature_data_url || live.signature_data_url || '',
  };
}

function formatTotalInWords(amount: number): string {
  const words = numberToIndianWords(amount).replace(/^Rupees\s+/, 'Indian Rupee ');
  return words;
}

function drawOuterFrame(doc: jsPDF) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(LINE_W);
  doc.rect(PAGE_MARGIN, PAGE_MARGIN, pageWidth - PAGE_MARGIN * 2, pageHeight - PAGE_MARGIN * 2 - 4);
}

function drawPageNumbers(doc: jsPDF, footerNote?: string) {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    drawOuterFrame(doc);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    if (footerNote) {
      doc.text(footerNote, PAGE_MARGIN, pageHeight - 9);
    }
    doc.text(String(i), pageWidth - PAGE_MARGIN, pageHeight - 9, { align: 'right' });
  }
}

/**
 * Draws the clean bordered bill header matching the uploaded Zoho-style format:
 * [ Logo ]   [ Legal Name / Address / GSTIN / Phone / Email / Website ]      [ Title ]
 */
function drawClassicHeader(
  doc: jsPDF,
  company: Partial<CompanySettings>,
  title: string,
  subtitle?: string,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - PAGE_MARGIN * 2;
  const x = PAGE_MARGIN;
  const y = PAGE_MARGIN;

  // Build deduplicated company lines
  const addressLines = [
    ...buildCleanAddressLines({
      address: company.address,
      city: company.city,
      state: company.state,
      pincode: company.pincode,
      includeCountry: true,
    }),
    company.gstin ? `GSTIN ${company.gstin}` : '',
    company.phone || '',
    company.email || '',
    company.website || '',
  ].filter(Boolean);

  const nameLines = doc.splitTextToSize(
    company.legal_name || 'Sai Shree Visionary Integrated Media',
    82,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const wrappedAddr: string[] = [];
  addressLines.forEach((line) => {
    wrappedAddr.push(...doc.splitTextToSize(line, 86));
  });

  const headerH = Math.max(36, 10 + nameLines.length * 5.2 + wrappedAddr.length * 3.5 + 4);

  // Outer header bottom line
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(LINE_W);
  doc.line(x, y + headerH, x + contentW, y + headerH);

  // Left: Company Logo
  const logoBoxX = x + 4;
  const logoBoxY = y + 3;
  const logoBoxW = 36;
  const logoBoxH = headerH - 6;
  if (company.logo_data_url) {
    addImageFit(doc, company.logo_data_url, logoBoxX, logoBoxY, logoBoxW, logoBoxH, 'center');
  } else {
    doc.setFillColor(...HEADER_FILL);
    doc.roundedRect(logoBoxX + 4, logoBoxY + 4, 28, Math.min(24, logoBoxH - 8), 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...NAVY);
    doc.text(company.trade_name?.slice(0, 4) || 'SSV', logoBoxX + 18, logoBoxY + 17, { align: 'center' });
  }

  // Middle: Legal Name & Details
  const infoX = x + 46;
  let cy = y + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...INK);
  doc.text(nameLines, infoX, cy);
  cy += nameLines.length * 5.0 + 0.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text(wrappedAddr, infoX, cy);

  // Right: Large clean document title (bottom-right aligned like reference)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(22);
  doc.setTextColor(...INK);
  doc.text(title, x + contentW - 4, y + headerH - (subtitle ? 8.5 : 4.5), { align: 'right' });

  if (subtitle) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...MUTED);
    doc.text(subtitle, x + contentW - 4, y + headerH - 3.5, { align: 'right' });
  }

  return y + headerH;
}

/**
 * Draws the 2-column bordered metadata strip:
 * Left: Quotation No / Invoice No / Date / Due Date
 * Right: Place Of Supply / Reverse Charge / Project
 */
function drawMetaGrid(
  doc: jsPDF,
  leftPairs: Array<[string, string]>,
  rightPairs: Array<[string, string]>,
  startY: number,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - PAGE_MARGIN * 2;
  const x = PAGE_MARGIN;
  const midX = x + contentW / 2;
  const rowCount = Math.max(leftPairs.length, rightPairs.length);
  const rowH = 4.6;
  const boxH = Math.max(12, rowCount * rowH + 4);

  doc.setDrawColor(...BORDER);
  doc.setLineWidth(LINE_W);
  doc.line(midX, startY, midX, startY + boxH);
  doc.line(x, startY + boxH, x + contentW, startY + boxH);

  let ly = startY + 5;
  leftPairs.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...INK);
    doc.text(k, x + 2.5, ly);
    doc.setFont('helvetica', 'bold');
    doc.text(`: ${v}`, x + 36, ly);
    ly += rowH;
  });

  let ry = startY + 5;
  rightPairs.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...INK);
    doc.text(k, midX + 2.5, ry);
    doc.setFont('helvetica', 'bold');
    doc.text(`: ${v}`, midX + 36, ry);
    ry += rowH;
  });

  return startY + boxH;
}

function drawBillToSection(
  doc: jsPDF,
  client: Partial<Client>,
  startY: number,
  label = 'Bill To',
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - PAGE_MARGIN * 2;
  const x = PAGE_MARGIN;

  // Header bar
  doc.setFillColor(...HEADER_FILL);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(LINE_W);
  doc.rect(x, startY, contentW, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...INK);
  doc.text(label, x + 2.5, startY + 4.1);

  const bodyY = startY + 6;
  const titleName = (client.business_name || client.client_name || '—').trim();
  const lines: string[] = [];
  if (client.business_name && client.client_name && client.business_name !== client.client_name) {
    lines.push(`Attn: ${client.client_name}`);
  }
  lines.push(
    ...buildCleanAddressLines({
      address: client.billing_address,
      city: client.city,
      state: client.state,
      pincode: client.pincode,
      includeCountry: true,
    }),
  );
  if (client.gstin) lines.push(`GSTIN ${client.gstin}`);
  if (client.phone) lines.push(`Ph: ${client.phone}`);

  const wrapped: string[] = [];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  lines.forEach((l) => wrapped.push(...doc.splitTextToSize(l, contentW - 8)));

  const boxH = Math.max(20, 7 + wrapped.length * 3.7 + 3);
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(LINE_W);
  doc.line(x, bodyY + boxH, x + contentW, bodyY + boxH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...INK);
  doc.text(titleName, x + 2.5, bodyY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(wrapped, x + 2.5, bodyY + 9);

  return bodyY + boxH;
}

/**
 * Grouped-header GST line items table matching the uploaded template:
 * # | Item & Description | HSN/SAC | Qty | Rate | CGST (% | Amt) | SGST (% | Amt) | Amount
 */
function drawClassicItemsTable(
  doc: jsPDF,
  items: CalculatedLineItem[],
  useIgst: boolean,
  startY: number,
  showTax = true,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - PAGE_MARGIN * 2;

  const head = !showTax
    ? [[
        '#',
        'Item & Description',
        'HSN/SAC',
        'Qty',
        'Unit',
        'Rate',
        'Discount',
        'Amount',
      ]]
    : useIgst
      ? [
          [
            { content: '#', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'Item & Description', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
            { content: 'HSN\n/SAC', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'Qty', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
            { content: 'Rate', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
            { content: 'IGST', colSpan: 2, styles: { halign: 'center' } },
            { content: 'Amount', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
          ],
          [
            { content: '%', styles: { halign: 'right' } },
            { content: 'Amt', styles: { halign: 'right' } },
          ],
        ]
      : [
          [
            { content: '#', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'Item & Description', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
            { content: 'HSN\n/SAC', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
            { content: 'Qty', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
            { content: 'Rate', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
            { content: 'CGST', colSpan: 2, styles: { halign: 'center' } },
            { content: 'SGST', colSpan: 2, styles: { halign: 'center' } },
            { content: 'Amount', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
          ],
          [
            { content: '%', styles: { halign: 'right' } },
            { content: 'Amt', styles: { halign: 'right' } },
            { content: '%', styles: { halign: 'right' } },
            { content: 'Amt', styles: { halign: 'right' } },
          ],
        ];

  const body = items.map((item, idx) => {
    const desc = item.description
      ? `${item.service_name}\n${item.description}`
      : item.service_name;

    if (!showTax) {
      return [
        String(idx + 1),
        desc,
        item.sac_code || '-',
        Number(item.quantity).toFixed(2),
        item.unit || 'Nos',
        formatINRPlain(item.rate),
        formatINRPlain(item.discount_amount),
        formatINRPlain(item.taxable_value),
      ];
    }

    if (useIgst) {
      return [
        String(idx + 1),
        desc,
        item.sac_code || '-',
        Number(item.quantity).toFixed(2),
        formatINRPlain(item.rate),
        `${item.igst_rate}%`,
        formatINRPlain(item.igst_amount),
        formatINRPlain(item.taxable_value),
      ];
    }

    return [
      String(idx + 1),
      desc,
      item.sac_code || '-',
      Number(item.quantity).toFixed(2),
      formatINRPlain(item.rate),
      `${item.cgst_rate}%`,
      formatINRPlain(item.cgst_amount),
      `${item.sgst_rate}%`,
      formatINRPlain(item.sgst_amount),
      formatINRPlain(item.taxable_value),
    ];
  });

  autoTable(doc, {
    startY,
    head: head as never,
    body,
    theme: 'grid',
    tableWidth: contentW,
    headStyles: {
      fillColor: HEADER_FILL,
      textColor: INK,
      fontSize: 7.4,
      fontStyle: 'bold',
      lineColor: BORDER,
      lineWidth: 0.25,
      cellPadding: 1.8,
    },
    styles: {
      fontSize: 7.5,
      textColor: INK,
      lineColor: BORDER,
      lineWidth: 0.25,
      cellPadding: 2.2,
      valign: 'top',
    },
    columnStyles: !showTax
      ? {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 84 },
          2: { cellWidth: 17, halign: 'center' },
          3: { cellWidth: 14, halign: 'right' },
          4: { cellWidth: 13, halign: 'center' },
          5: { cellWidth: 19, halign: 'right' },
          6: { cellWidth: 14, halign: 'right' },
          7: { cellWidth: 17, halign: 'right' },
        }
      : useIgst
        ? {
            0: { cellWidth: 8, halign: 'center' },
            1: { cellWidth: 74 },
            2: { cellWidth: 16, halign: 'center' },
            3: { cellWidth: 14, halign: 'right' },
            4: { cellWidth: 20, halign: 'right' },
            5: { cellWidth: 12, halign: 'right' },
            6: { cellWidth: 20, halign: 'right' },
            7: { cellWidth: 22, halign: 'right' },
          }
        : {
            0: { cellWidth: 7, halign: 'center' },
            1: { cellWidth: 53 },
            2: { cellWidth: 16, halign: 'center' },
            3: { cellWidth: 13, halign: 'right' },
            4: { cellWidth: 19, halign: 'right' },
            5: { cellWidth: 11, halign: 'right' },
            6: { cellWidth: 17, halign: 'right' },
            7: { cellWidth: 11, halign: 'right' },
            8: { cellWidth: 17, halign: 'right' },
            9: { cellWidth: 22, halign: 'right' },
          },
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN },
  });

  return (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY + 25;
}

/**
 * Groups tax totals by rate for clean display rows like CGST9 (9%), SGST9 (9%), IGST18 (18%)
 */
function buildTaxBreakdownRows(
  items: CalculatedLineItem[],
  totals: { cgst_total: number; sgst_total: number; igst_total: number },
  useIgst: boolean,
  showTax: boolean,
): Array<[string, string]> {
  if (!showTax) return [];
  const rows: Array<[string, string]> = [];
  if (useIgst) {
    const map = new Map<number, number>();
    items.forEach((it) => {
      if (it.igst_rate > 0 && it.igst_amount > 0) {
        map.set(it.igst_rate, (map.get(it.igst_rate) || 0) + Number(it.igst_amount));
      }
    });
    if (map.size > 0) {
      Array.from(map.entries())
        .sort((a, b) => a[0] - b[0])
        .forEach(([rate, amt]) => rows.push([`IGST${rate} (${rate}%)`, formatINRPlain(amt)]));
    } else if (totals.igst_total > 0) {
      rows.push(['IGST', formatINRPlain(totals.igst_total)]);
    }
  } else {
    const cMap = new Map<number, number>();
    const sMap = new Map<number, number>();
    items.forEach((it) => {
      if (it.cgst_rate > 0 && it.cgst_amount > 0) {
        cMap.set(it.cgst_rate, (cMap.get(it.cgst_rate) || 0) + Number(it.cgst_amount));
      }
      if (it.sgst_rate > 0 && it.sgst_amount > 0) {
        sMap.set(it.sgst_rate, (sMap.get(it.sgst_rate) || 0) + Number(it.sgst_amount));
      }
    });
    const rates = Array.from(new Set([...cMap.keys(), ...sMap.keys()])).sort((a, b) => a - b);
    if (rates.length > 0) {
      rates.forEach((rate) => {
        if (cMap.has(rate)) rows.push([`CGST${rate} (${rate}%)`, formatINRPlain(cMap.get(rate)!)]);
        if (sMap.has(rate)) rows.push([`SGST${rate} (${rate}%)`, formatINRPlain(sMap.get(rate)!)]);
      });
    } else {
      if (totals.cgst_total > 0) rows.push(['CGST', formatINRPlain(totals.cgst_total)]);
      if (totals.sgst_total > 0) rows.push(['SGST', formatINRPlain(totals.sgst_total)]);
    }
  }
  return rows;
}

/**
 * Draws the exact Zoho-style split footer block:
 * Left:  Total In Words (bold italic) + Notes + Bank Details + Terms
 * Right: Totals box (Sub Total, Discount, CGST9/SGST9, Round Off, Total)
 *        + Signature box with uploaded signature image + "Authorized Signature"
 */
function drawClassicSummaryAndSign(
  doc: jsPDF,
  params: {
    items: CalculatedLineItem[];
    totals: {
      subtotal: number;
      discount_total: number;
      taxable_total: number;
      cgst_total: number;
      sgst_total: number;
      igst_total: number;
      round_off: number;
      grand_total: number;
    };
    company: Partial<CompanySettings>;
    startY: number;
    useIgst: boolean;
    showTax: boolean;
    showBank?: boolean;
    notes?: string;
    terms?: string;
  },
) {
  const { items, totals, company, useIgst, showTax, showBank = false, notes, terms } = params;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentW = pageWidth - PAGE_MARGIN * 2;
  const x = PAGE_MARGIN;

  let y = params.startY;
  if (y > pageHeight - 85) {
    doc.addPage();
    y = PAGE_MARGIN + 4;
  }

  const rightW = 78;
  const leftW = contentW - rightW;
  const rightX = x + leftW;

  // Build right-side summary rows
  const sumRows: Array<[string, string, boolean]> = [
    ['Sub Total', formatINRPlain(totals.taxable_total), false],
  ];
  if (Number(totals.discount_total) > 0) {
    sumRows.splice(0, 0, ['Gross Subtotal', formatINRPlain(totals.subtotal), false]);
    sumRows.splice(1, 0, ['Discount', `- ${formatINRPlain(totals.discount_total)}`, false]);
  }
  buildTaxBreakdownRows(items, totals, useIgst, showTax).forEach(([k, v]) => {
    sumRows.push([k, v, false]);
  });
  if (Math.abs(Number(totals.round_off || 0)) > 0.001) {
    sumRows.push(['Round Off', formatINRPlain(totals.round_off), false]);
  }
  sumRows.push(['Total', `Rs. ${formatINRPlain(totals.grand_total)}`, true]);

  const rowH = 4.9;
  const totalsBoxH = sumRows.length * rowH + 6;
  const sigBoxH = 27;

  // Left-side text block height calculation
  const wordsText = formatTotalInWords(totals.grand_total);
  const wordsLines = doc.splitTextToSize(wordsText, leftW - 6);
  const noteStr = (notes || 'Looking forward for your business.').trim();
  const noteLines = doc.splitTextToSize(noteStr, leftW - 6);

  const bankLines: string[] = [];
  if (showBank && (company.bank_name || company.account_number || company.upi_id)) {
    if (company.account_holder) bankLines.push(`A/c Name: ${company.account_holder}`);
    if (company.bank_name) bankLines.push(`Bank: ${company.bank_name}${company.branch ? `, ${company.branch}` : ''}`);
    if (company.account_number) bankLines.push(`A/c No: ${company.account_number}`);
    if (company.ifsc_code) bankLines.push(`IFSC: ${company.ifsc_code}`);
    if (company.upi_id) bankLines.push(`UPI: ${company.upi_id}`);
  }

  const termsLines = terms ? doc.splitTextToSize(terms, leftW - 6) : [];
  let leftContentH = 7 + wordsLines.length * 3.8 + 5 + 4 + noteLines.length * 3.6;
  if (bankLines.length > 0) leftContentH += 6 + bankLines.length * 3.6;
  if (termsLines.length > 0) leftContentH += 6 + termsLines.length * 3.4;

  const rightTotalH = totalsBoxH + sigBoxH;
  const blockH = Math.max(leftContentH + 4, rightTotalH);

  // Vertical divider between left & right columns + full-width bottom rule for crisp symmetry
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(LINE_W);
  doc.line(rightX, y, rightX, y + blockH);
  // Divider between totals box and signature box
  doc.line(rightX, y + totalsBoxH, rightX + rightW, y + totalsBoxH);
  // Clean full-width bottom rule closing the summary & signature section
  doc.line(x, y + blockH, x + contentW, y + blockH);

  // Render Left column
  let ly = y + 5.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text('Total In Words', x + 3, ly);
  ly += 4.2;

  doc.setFont('helvetica', 'bolditalic');
  doc.setFontSize(8);
  doc.text(wordsLines, x + 3, ly);
  ly += wordsLines.length * 3.8 + 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text('Notes', x + 3, ly);
  ly += 4;
  doc.text(noteLines, x + 3, ly);
  ly += noteLines.length * 3.6 + 4.5;

  if (bankLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('Bank Details', x + 3, ly);
    ly += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.text(bankLines, x + 3, ly);
    ly += bankLines.length * 3.6 + 4.5;
  }

  if (termsLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text('Terms & Conditions', x + 3, ly);
    ly += 3.8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...MUTED);
    doc.text(termsLines, x + 3, ly);
  }

  // Render Right totals box
  let ry = y + 5.5;
  sumRows.forEach(([label, val, isBold]) => {
    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setFontSize(isBold ? 8.8 : 7.8);
    doc.setTextColor(...INK);
    doc.text(label, rightX + 41, ry, { align: 'right' });
    doc.text(val, rightX + rightW - 3, ry, { align: 'right' });
    ry += rowH;
  });

  // Render Signature box anchored neatly to bottom of the section
  const sigTop = y + totalsBoxH;
  const actualSigH = blockH - totalsBoxH;
  if (company.signature_data_url) {
    addImageFit(doc, company.signature_data_url, rightX + 12, sigTop + 2, rightW - 24, Math.max(12, actualSigH - 9), 'center');
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK);
  doc.text('Authorized Signature', rightX + rightW / 2, y + blockH - 2.8, { align: 'center' });

  return y + blockH;
}

// =============================================================================
// EXPORTED DOCUMENT GENERATORS
// =============================================================================

export function generateInvoicePdf(
  invoice: Invoice,
  company: Partial<CompanySettings>,
  action: 'download' | 'print' = 'download',
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const merged = resolveBranding(invoice.company_snapshot || {}, company);
  const client = invoice.client_snapshot || {};
  const isBOS = invoice.doc_type === 'bill_of_supply';
  const useIgst = shouldChargeIgst(invoice.supply_nature);

  let y = drawClassicHeader(
    doc,
    merged,
    isBOS ? 'Bill of Supply' : 'Tax Invoice',
    invoice.status === 'cancelled'
      ? 'CANCELLED'
      : invoice.status === 'draft'
        ? 'DRAFT — NOT ISSUED'
        : 'Original for Recipient',
  );

  y = drawMetaGrid(
    doc,
    [
      ['Invoice No', invoice.invoice_number],
      ['Invoice Date', formatDateSlash(invoice.invoice_date)],
      ['Due Date', formatDateSlash(invoice.due_date)],
    ],
    [
      ['Place Of Supply', `${invoice.place_of_supply} (${invoice.place_of_supply_code})`],
      ['Reverse Charge', invoice.is_reverse_charge ? 'Yes' : 'No'],
      ...(invoice.project_name ? ([['Project', invoice.project_name]] as Array<[string, string]>) : []),
    ],
    y,
  );

  y = drawBillToSection(doc, client, y, 'Bill To');

  if (invoice.status === 'cancelled') {
    doc.setTextColor(220, 38, 38);
    doc.setFontSize(44);
    doc.setFont('helvetica', 'bold');
    doc.text('CANCELLED', 105, 165, { align: 'center', angle: 30 });
  }

  y = drawClassicItemsTable(doc, invoice.items || [], useIgst, y, !isBOS);

  drawClassicSummaryAndSign(doc, {
    items: invoice.items || [],
    totals: invoice,
    company: merged,
    startY: y,
    useIgst,
    showTax: !isBOS,
    showBank: true,
    notes: invoice.notes || 'Looking forward for your business.',
    terms: invoice.terms_conditions || invoice.payment_terms || merged.default_terms_conditions,
  });

  drawPageNumbers(doc, merged.invoice_footer || undefined);

  if (action === 'print') {
    doc.autoPrint();
    window.open(doc.output('bloburl'), '_blank');
  } else {
    doc.save(`${invoice.invoice_number.replace(/\//g, '-')}.pdf`);
  }
}

export function generateQuotationPdf(
  quotation: Quotation,
  company: Partial<CompanySettings>,
  action: 'download' | 'print' = 'download',
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const merged = resolveBranding({}, company);
  const client = quotation.client_snapshot || {};
  const useIgst = shouldChargeIgst(quotation.supply_nature);

  let y = drawClassicHeader(doc, merged, 'Quote');

  y = drawMetaGrid(
    doc,
    [
      ['Quotation No', quotation.quotation_number],
      ['Quote Date', formatDateSlash(quotation.quotation_date)],
      ...(quotation.valid_until ? ([['Valid Until', formatDateSlash(quotation.valid_until)]] as Array<[string, string]>) : []),
    ],
    [
      ['Place Of Supply', `${quotation.place_of_supply} (${quotation.place_of_supply_code})`],
      ...(quotation.project_name ? ([['Project', quotation.project_name]] as Array<[string, string]>) : []),
    ],
    y,
  );

  y = drawBillToSection(doc, client, y, 'Bill To');
  y = drawClassicItemsTable(doc, quotation.items || [], useIgst, y, true);

  drawClassicSummaryAndSign(doc, {
    items: quotation.items || [],
    totals: quotation,
    company: merged,
    startY: y,
    useIgst,
    showTax: true,
    showBank: false,
    notes: quotation.notes || 'Looking forward for your business.',
    terms: quotation.terms_conditions || undefined,
  });

  drawPageNumbers(doc);

  if (action === 'print') {
    doc.autoPrint();
    window.open(doc.output('bloburl'), '_blank');
  } else {
    doc.save(`${quotation.quotation_number.replace(/\//g, '-')}.pdf`);
  }
}

export function generateProformaPdf(
  proforma: ProformaInvoice,
  company: Partial<CompanySettings>,
  action: 'download' | 'print' = 'download',
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const merged = resolveBranding({}, company);
  const client = proforma.client_snapshot || {};
  const useIgst = shouldChargeIgst(proforma.supply_nature);

  let y = drawClassicHeader(
    doc,
    merged,
    'Proforma Invoice',
    'PROFORMA — NOT A GST TAX INVOICE',
  );

  y = drawMetaGrid(
    doc,
    [
      ['Proforma No', proforma.proforma_number],
      ['Date', formatDateSlash(proforma.proforma_date)],
      ...(proforma.valid_until ? ([['Valid Until', formatDateSlash(proforma.valid_until)]] as Array<[string, string]>) : []),
    ],
    [
      ['Place Of Supply', `${proforma.place_of_supply} (${proforma.place_of_supply_code})`],
      ...(proforma.project_name ? ([['Project', proforma.project_name]] as Array<[string, string]>) : []),
    ],
    y,
  );

  y = drawBillToSection(doc, client, y, 'Bill To');
  y = drawClassicItemsTable(doc, proforma.items || [], useIgst, y, true);

  drawClassicSummaryAndSign(doc, {
    items: proforma.items || [],
    totals: proforma,
    company: merged,
    startY: y,
    useIgst,
    showTax: true,
    showBank: true,
    notes: proforma.notes || 'PROFORMA INVOICE — Tax Invoice will be issued upon actual supply of service.',
    terms: proforma.payment_terms || undefined,
  });

  drawPageNumbers(doc, 'PROFORMA INVOICE — Not valid for claiming ITC.');

  if (action === 'print') {
    doc.autoPrint();
    window.open(doc.output('bloburl'), '_blank');
  } else {
    doc.save(`${proforma.proforma_number.replace(/\//g, '-')}.pdf`);
  }
}

export function generateNotePdf(
  note: CreditDebitNote,
  kind: 'credit' | 'debit',
  company: Partial<CompanySettings>,
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const merged = resolveBranding({}, company);
  const client = note.client_snapshot || {};
  const useIgst = shouldChargeIgst(note.supply_nature);
  const isStatutory = note.classification === 'gst_statutory';

  let y = drawClassicHeader(
    doc,
    merged,
    kind === 'credit' ? 'Credit Note' : 'Debit Note',
    isStatutory ? 'Statutory GST Document' : 'Commercial Adjustment Note',
  );

  y = drawMetaGrid(
    doc,
    [
      ['Note No', note.note_number],
      ['Note Date', formatDateSlash(note.note_date)],
      ['Original Invoice', note.original_invoice_number || '-'],
    ],
    [
      ['Place Of Supply', `${note.place_of_supply} (${note.place_of_supply_code})`],
      ['Reason', note.reason || '-'],
    ],
    y,
  );

  y = drawBillToSection(doc, client, y, 'Bill To');
  y = drawClassicItemsTable(doc, note.items || [], useIgst, y, isStatutory);

  drawClassicSummaryAndSign(doc, {
    items: note.items || [],
    totals: {
      subtotal: note.taxable_total,
      discount_total: 0,
      taxable_total: note.taxable_total,
      cgst_total: note.cgst_total,
      sgst_total: note.sgst_total,
      igst_total: note.igst_total,
      round_off: note.round_off,
      grand_total: note.grand_total,
    },
    company: merged,
    startY: y,
    useIgst,
    showTax: isStatutory,
    showBank: false,
    notes: note.notes || note.reason,
  });

  drawPageNumbers(doc);
  doc.save(`${note.note_number.replace(/\//g, '-')}.pdf`);
}

export function generateAdvanceVoucherPdf(adv: AdvanceReceipt, company: Partial<CompanySettings>) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const merged = resolveBranding({}, company);
  const client = adv.client_snapshot || {};
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - PAGE_MARGIN * 2;

  let y = drawClassicHeader(doc, merged, 'Receipt Voucher', 'Advance Payment under GST');
  y = drawMetaGrid(
    doc,
    [
      ['Voucher No', adv.voucher_number],
      ['Receipt Date', formatDateSlash(adv.receipt_date)],
      ['Financial Year', adv.financial_year],
    ],
    [
      ['Place Of Supply', `${adv.place_of_supply} (${adv.place_of_supply_code})`],
      ['Payment Method', adv.payment_method.replace('_', ' ').toUpperCase()],
      ['Transaction Ref', adv.transaction_ref || '-'],
    ],
    y,
  );
  y = drawBillToSection(doc, client, y, 'Received From');

  autoTable(doc, {
    startY: y,
    tableWidth: contentW,
    theme: 'grid',
    head: [['Description', 'SAC', 'Taxable', 'CGST', 'SGST', 'IGST', 'Gross Amount']],
    body: [[
      adv.project_name || `Advance Receipt (${adv.gst_treatment.toUpperCase()} @ ${adv.gst_rate}%)`,
      adv.sac_code || '998314',
      formatINRPlain(adv.taxable_value),
      formatINRPlain(adv.cgst_amount),
      formatINRPlain(adv.sgst_amount),
      formatINRPlain(adv.igst_amount),
      formatINRPlain(adv.gross_amount),
    ]],
    headStyles: { fillColor: HEADER_FILL, textColor: INK, lineColor: BORDER, lineWidth: 0.25, fontSize: 7.5 },
    styles: { fontSize: 7.8, textColor: INK, lineColor: BORDER, lineWidth: 0.25 },
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN },
  });
  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20;

  drawClassicSummaryAndSign(doc, {
    items: [],
    totals: {
      subtotal: adv.taxable_value,
      discount_total: 0,
      taxable_total: adv.taxable_value,
      cgst_total: adv.cgst_amount,
      sgst_total: adv.sgst_amount,
      igst_total: adv.igst_amount,
      round_off: 0,
      grand_total: adv.gross_amount,
    },
    company: merged,
    startY: y,
    useIgst: Number(adv.igst_amount) > 0,
    showTax: adv.is_gst_applicable,
    showBank: false,
    notes: `${adv.notes || 'Receipt voucher issued as per applicable GST Time of Supply rules.'}\nAdjusted: Rs. ${formatINRPlain(adv.adjusted_amount)} | Unadjusted Balance: Rs. ${formatINRPlain(adv.unadjusted_amount)}`,
  });

  drawPageNumbers(doc);
  doc.save(`${adv.voucher_number.replace(/\//g, '-')}.pdf`);
}

export function generatePaymentReceiptPdf(payment: Payment, company: Partial<CompanySettings>) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const merged = resolveBranding({}, company);
  const client = payment.client_snapshot || {};
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - PAGE_MARGIN * 2;

  let y = drawClassicHeader(doc, merged, 'Payment Receipt');
  y = drawMetaGrid(
    doc,
    [
      ['Receipt No', payment.receipt_number],
      ['Payment Date', formatDateSlash(payment.payment_date)],
      ['Financial Year', payment.financial_year],
    ],
    [
      ['Payment Method', payment.payment_method.replace('_', ' ').toUpperCase()],
      ['Transaction ID', payment.transaction_id || payment.reference || '-'],
      ['Bank Details', payment.bank_details || '-'],
    ],
    y,
  );
  y = drawBillToSection(doc, client, y, 'Received From');

  const body = payment.allocations?.length
    ? payment.allocations.map((a, i) => [String(i + 1), a.invoice_number || a.invoice_id, formatINRPlain(a.amount)])
    : [['1', 'Unallocated / On-Account Payment', formatINRPlain(payment.amount)]];

  autoTable(doc, {
    startY: y,
    tableWidth: contentW,
    theme: 'grid',
    head: [['#', 'Invoice / Reference', 'Amount Received (Rs.)']],
    body,
    headStyles: { fillColor: HEADER_FILL, textColor: INK, lineColor: BORDER, lineWidth: 0.25, fontSize: 7.8 },
    styles: { fontSize: 8, textColor: INK, lineColor: BORDER, lineWidth: 0.25 },
    columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 2: { cellWidth: 45, halign: 'right' } },
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN },
  });
  y = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20;

  drawClassicSummaryAndSign(doc, {
    items: [],
    totals: {
      subtotal: payment.amount,
      discount_total: 0,
      taxable_total: payment.amount,
      cgst_total: 0,
      sgst_total: 0,
      igst_total: 0,
      round_off: 0,
      grand_total: payment.amount,
    },
    company: merged,
    startY: y,
    useIgst: false,
    showTax: false,
    showBank: false,
    notes: payment.notes || 'Thank you for your payment.',
  });

  drawPageNumbers(doc);
  doc.save(`${payment.receipt_number.replace(/\//g, '-')}.pdf`);
}

export function generateReportPdf(
  title: string,
  subtitle: string,
  columns: string[],
  rows: Array<Array<string | number>>,
  company: Partial<CompanySettings>,
  filename: string,
) {
  const doc = new jsPDF({
    orientation: columns.length > 6 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  const merged = resolveBranding({}, company);
  const y = drawClassicHeader(doc, merged, title, subtitle);
  autoTable(doc, {
    startY: y + 2,
    head: [columns],
    body: rows,
    theme: 'grid',
    headStyles: { fillColor: HEADER_FILL, textColor: INK, lineColor: BORDER, lineWidth: 0.25, fontSize: 7.5 },
    styles: { fontSize: 7.3, textColor: INK, lineColor: BORDER, lineWidth: 0.2, cellPadding: 2 },
    margin: { left: PAGE_MARGIN, right: PAGE_MARGIN },
  });
  drawPageNumbers(doc, `Generated on ${formatDateIN(new Date().toISOString())} | SSV GST Billing`);
  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
