/** Shared items table for the quotation PDFs (Create, Edit and the saved-quotation download). */

export interface PdfRow {
  desc: string;
  size?: string;
  unitPrice: number;
  qty: number | string;
  amount: number;
}
export interface PdfItem { name: string; subs: PdfRow[]; }

const LINE = '#4b5563';
const GRID = '36px 1fr 110px 65px 125px';
const letters = 'abcdefghijklmnopqrstuvwxyz';

function esc(v: string): string {
  return (v || '').toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const money = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** Column titles row. */
export const ITEMS_TABLE_HEAD = `<div style="display:grid;grid-template-columns:${GRID};background:#f3f4f6;border-bottom:1px solid ${LINE};font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#111827;">
  <div style="padding:9px 6px;line-height:1.3;border-right:1px solid ${LINE};text-align:center;">#</div>
  <div style="padding:9px 12px;line-height:1.3;border-right:1px solid ${LINE};">DESCRIPTION</div>
  <div style="padding:9px 12px;line-height:1.3;border-right:1px solid ${LINE};text-align:right;">UNIT PRICE</div>
  <div style="padding:9px 6px;line-height:1.3;border-right:1px solid ${LINE};text-align:center;">QTY</div>
  <div style="padding:9px 12px;line-height:1.3;text-align:right;">AMOUNT</div>
</div>`;

/** Outer box style for the table. */
export const ITEMS_TABLE_BOX = `border:1px solid ${LINE};border-radius:6px;overflow:hidden;margin-bottom:8px;background:#fff;`;

/** `keep` rows (item / heading titles) must stay on the same page as the row that follows them. */
const row = (cells: string[], keep = false) =>
  `<div class="r"${keep ? ' data-keep="1"' : ''} style="display:grid;grid-template-columns:${GRID};border-bottom:1px solid ${LINE};background:#fff;">${cells.join('')}</div>`;

const cell = (inner: string, style = '', last = false) =>
  `<div style="${last ? '' : `border-right:1px solid ${LINE};`}${style}">${inner}</div>`;

/** Item rows: item title, then a heading per description, then its size rows. */
export function buildItemRowsHtml(items: PdfItem[]): string {
  let html = '';

  items.forEach((item, i) => {
    html += row([
      cell(`${i + 1}.`, 'padding:8px 6px;line-height:1.35;text-align:center;color:#ea580c;font-weight:600;font-size:12.5px;'),
      cell(esc(item.name), 'padding:8px 12px 8px 18px;line-height:1.35;font-weight:600;color:#dc2626;font-size:12.5px;'),
      cell(''), cell(''), cell('', '', true),
    ], true);

    let label = 0;
    let lastHeading = '';

    item.subs.forEach(sub => {
      const desc = (sub.desc || '').trim();
      const size = (sub.size || '').trim();
      const headingOnly = !!desc && !size && !(sub.unitPrice > 0);

      // A description starts a new heading, unless it repeats the one just above
      if (desc && (headingOnly || desc !== lastHeading)) {
        html += row([
          cell(`${letters[label] ?? label + 1}.`, 'padding:7px 6px;line-height:1.35;text-align:center;color:#ea580c;font-weight:600;font-size:11.5px;'),
          cell(esc(desc), 'padding:7px 12px 7px 18px;line-height:1.35;font-weight:600;color:#1f2937;font-size:12px;'),
          cell(''), cell(''), cell('', '', true),
        ], true);
        label++;
        lastHeading = desc;
      }
      if (headingOnly) return;

      html += row([
        cell(''),
        cell(size ? `Size: <span style="color:#111827;font-weight:500;">${esc(size)}</span>` : '',
          'padding:7px 12px 9px 18px;line-height:1.35;font-size:11.5px;font-weight:500;color:#4b5563;'),
        cell(sub.unitPrice ? money(sub.unitPrice) : '', 'padding:7px 12px 9px;line-height:1.35;text-align:right;font-size:11.5px;font-weight:500;color:#1f2937;font-variant-numeric:tabular-nums;'),
        cell(String(sub.qty ?? ''), 'padding:7px 6px 9px;line-height:1.35;text-align:center;font-size:11.5px;font-weight:500;color:#1f2937;'),
        cell(sub.amount > 0 ? money(sub.amount) : '', 'padding:7px 12px 9px;line-height:1.35;text-align:right;font-size:11.5px;font-weight:600;color:#111827;font-variant-numeric:tabular-nums;', true),
      ]);
    });
  });

  return html;
}

export interface SpecGroup { category: string; sizes: { size: string; qty: string | number }[]; }

/** "Borders : in 6mm Thickness" -> "Borders (6mm Thickness)" */
function specCategory(desc: string): string {
  const m = desc.match(/^(.*?)\s*:\s*(?:in\s+)?(.+)$/i);
  return m ? `${m[1].trim()} (${m[2].trim()})` : desc;
}

/**
 * Specifications page: one entry per description with its sizes as chips.
 * Same grouping rule as the items table, so both pages always agree.
 */
export function buildSpecGroups(item: PdfItem): SpecGroup[] {
  const groups: SpecGroup[] = [];
  let current: SpecGroup | null = null;
  let lastHeading = '';

  item.subs.forEach(sub => {
    const desc = (sub.desc || '').trim();
    const size = (sub.size || '').trim();
    const headingOnly = !!desc && !size && !(sub.unitPrice > 0);

    if (desc && (headingOnly || desc !== lastHeading)) {
      current = { category: specCategory(desc), sizes: [] };
      groups.push(current);
      lastHeading = desc;
    }
    if (size) {
      if (!current) { current = { category: 'Specifications', sizes: [] }; groups.push(current); }
      current.sizes.push({ size, qty: sub.qty || '1' });
    }
  });

  return groups;
}
