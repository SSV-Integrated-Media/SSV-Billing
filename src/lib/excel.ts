import * as XLSX from 'xlsx';

export function exportToExcel(
  filename: string,
  sheets: Array<{ name: string; rows: Array<Record<string, unknown>> }>,
): void {
  const workbook = XLSX.utils.book_new();
  sheets.forEach(({ name, rows }) => {
    const safeName = name.slice(0, 31).replace(/[\\/?*[\]:]/g, '_');
    const data = rows.length ? rows : [{ Message: 'No records found for selected filters' }];
    const sheet = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(workbook, sheet, safeName);
  });
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}
