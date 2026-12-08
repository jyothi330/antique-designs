/** Last page of the quotation PDFs: a payment receipt (Create, Edit and the saved-quotation download). */
import logoB64 from '../assets/logoData';
import type { ReceiptFields } from '../types';

export const EMPTY_RECEIPT: ReceiptFields = {
  no: '', date: '', receivedFrom: '', amount: '', paymentRef: '', dated: '', drawnOn: '', towards: 'Advance Payment',
};

/** yyyy-mm-dd -> dd-mm-yyyy (blank stays blank) */
const fmtReceiptDate = (iso: string) => {
  const [y, m, d] = (iso || '').split('-');
  return y && m && d ? `${d}-${m}-${y}` : (iso || '');
};

const ONES = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN',
  'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

function below1000(n: number): string {
  const parts: string[] = [];
  if (n >= 100) { parts.push(ONES[Math.floor(n / 100)], 'HUNDRED'); n %= 100; }
  if (n >= 20)  { parts.push(TENS[Math.floor(n / 10)]); n %= 10; }
  if (n > 0)    { parts.push(ONES[n]); }
  return parts.join(' ');
}

/** Indian numbering (lakh / crore), e.g. 453658 -> "FOUR LAKH FIFTY THREE THOUSAND SIX HUNDRED FIFTY EIGHT". */
export function intInWords(n: number): string {
  if (n === 0) return 'ZERO';
  const units: [number, string][] = [[10000000, 'CRORE'], [100000, 'LAKH'], [1000, 'THOUSAND']];
  const parts: string[] = [];
  for (const [size, name] of units) {
    if (n >= size) { parts.push(below1000(Math.floor(n / size)), name); n %= size; }
  }
  if (n > 0) parts.push(below1000(n));
  return parts.join(' ');
}

export function rupeesInWords(amount: number): string {
  const total  = Math.round(Math.max(amount, 0) * 100);
  const rupees = Math.floor(total / 100);
  const paise  = total % 100;
  let out = `RUPEES ${intInWords(rupees)}`;
  if (paise > 0) out += ` AND ${intInWords(paise)} PAISE`;
  return `${out} ONLY`;
}

function esc(v: string): string {
  return (v || '').toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const LABEL = 'font-style:italic;font-weight:700;color:#374151;font-size:12.5px;white-space:nowrap;line-height:22px;';
const LINE  = 'border-bottom:1.5px dotted #9ca3af;min-height:22px;padding:0 8px 1px;font-weight:600;color:#111827;font-size:12.5px;line-height:20px;';

/** One field: italic label followed by a dotted write-in line (optionally pre-filled). Fixed `width` in px, else fills the row. */
const field = (label: string, value = '', width?: number) =>
  `<div style="display:flex;align-items:flex-end;gap:8px;${width ? `width:${width}px;flex-shrink:0;` : 'flex:1;'}">
    <span style="${LABEL}">${label}</span>
    <span style="${LINE}flex:1;">${esc(value)}</span>
  </div>`;

/** Right-hand column (Date / Dated / towards / signature) shares one width and left edge so everything lines up. */
const RIGHT_COL = 300;
const COL_GAP = 32;

export interface ReceiptParams {
  companyName: string;
  address: string;
  custName: string;
  /** Quotation number - only its leading serial (e.g. "017") is printed as the receipt No., unless one is typed in the form. */
  qNo: string;
  /** Advance due - used when the form's amount is left blank. */
  amount: number;
  totalPages: number;
  /** Values typed in the form; blank ones stay as dotted lines (name and amount fall back to the automatic values). */
  fields?: ReceiptFields;
}

/** A full `.page` holding the receipt card. */
export function buildReceiptPageHtml(p: ReceiptParams): string {
  const f = p.fields ?? EMPTY_RECEIPT;
  const typedAmt = parseFloat((f.amount || '').replace(/,/g, ''));
  const amount   = typedAmt > 0 ? typedAmt : p.amount;
  const received = f.receivedFrom.trim() || p.custName;
  const rawNo    = f.no.trim() || p.qNo.split('_')[0] || '';
  const receiptNo = rawNo.replace(/^#\s*/, '');
  const words    = rupeesInWords(amount);
  // Long amounts in words shrink so they stay on the one dotted line
  const wordsSize = words.length <= 55 ? 12.5 : words.length <= 70 ? 11 : words.length <= 90 ? 9.5 : 8.5;

  const parts = p.companyName.split(' ');
  const first = parts[0] || 'ANTIQUE';
  const rest  = parts.slice(1).join(' ') || 'DESIGNS';
  const amt   = amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return `<!-- PAGE ${p.totalPages} : RECEIPT -->
<div class="page" style="margin-top:24px;">
  <div style="display:flex;flex-direction:column;flex-grow:1;justify-content:space-between;">
    <div>
      <div style="text-align:center;padding:10px 40px;border-bottom:2px solid #e85d04;margin-bottom:20px;">
        <h2 style="font-size:18px;font-weight:900;letter-spacing:.1em;color:#e85d04;text-transform:uppercase;margin:0;">Payment Receipt</h2>
      </div>

      <div style="border:2px solid #ff8c42;border-radius:18px;padding:26px 36px 24px;background:#fff;">
        <!-- Header -->
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:20px;">
          <div style="display:flex;align-items:center;gap:14px;">
            <img src="${logoB64}" alt="logo" style="height:56px;width:auto;object-fit:contain;display:block;" />
            <div>
              <div style="font-family:'Cinzel','Georgia',serif;font-size:24px;line-height:1.15;font-weight:700;letter-spacing:.08em;color:#1a1208;text-transform:uppercase;">${esc(first)}</div>
              <div style="font-family:'Cinzel','Georgia',serif;font-size:24px;line-height:1.15;font-weight:700;letter-spacing:.08em;color:#1a1208;text-transform:uppercase;">${esc(rest)}</div>
              <div style="font-size:10px;font-weight:700;font-style:italic;color:#e85d04;margin-top:3px;">Decorative Metal Art ...</div>
            </div>
          </div>
          <div style="text-align:right;">
            <div style="display:inline-block;border:2px solid #e85d04;border-radius:8px;padding:4px 22px;font-size:16px;font-weight:800;letter-spacing:.2em;color:#e85d04;">RECEIPT</div>
            <div style="font-size:8.5px;font-weight:600;line-height:1.5;color:#374151;margin-top:8px;max-width:250px;margin-left:auto;">${esc(p.address)}</div>
          </div>
        </div>

        <div style="height:2px;background:#ff8c42;margin:16px 0 22px;"></div>

        <div style="display:flex;flex-direction:column;gap:22px;">
          <div style="display:flex;gap:${COL_GAP}px;align-items:flex-end;">
            <div style="display:flex;align-items:flex-end;gap:8px;flex:1;">
              <span style="font-size:14px;font-weight:800;color:#1a1208;line-height:22px;">No.</span>
              <span style="${LINE}width:110px;color:#dc2626;font-size:16px;font-weight:800;white-space:nowrap;overflow:hidden;">${esc(receiptNo)}</span>
            </div>
            ${field('Date :', fmtReceiptDate(f.date), RIGHT_COL)}
          </div>
          ${field('Received from Mr./Mrs./Ms.', received)}
          <div style="display:flex;align-items:flex-end;gap:8px;flex:1;">
            <span style="${LABEL}">a sum of Rupees</span>
            <span style="${LINE}flex:1;font-size:${wordsSize}px;white-space:nowrap;overflow:hidden;">${esc(words)}</span>
          </div>
          <div style="display:flex;gap:${COL_GAP}px;">
            ${field('by Cash / Cheque / D.D. No.', f.paymentRef)}
            ${field('Dated', fmtReceiptDate(f.dated), RIGHT_COL)}
          </div>
          <div style="display:flex;gap:${COL_GAP}px;">
            ${field('Drawn on', f.drawnOn)}
            ${field('towards', f.towards, RIGHT_COL)}
          </div>
        </div>

        <!-- Amount + signature -->
        <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:36px;">
          <div style="display:flex;align-items:center;gap:12px;">
            <span style="font-size:20px;font-weight:800;color:#1a1208;">Rs.</span>
            <div style="border:2px solid #374151;border-radius:8px;padding:6px 22px;font-size:20px;font-weight:800;color:#1a1208;box-shadow:0 2px 0 #9ca3af;">${amt} /-</div>
          </div>
          <div style="width:${RIGHT_COL}px;text-align:center;">
            <div style="font-size:10.5px;font-weight:700;color:#374151;margin-bottom:42px;">For ${esc(p.companyName.toUpperCase())}</div>
            <div style="border-top:1.5px solid #374151;padding-top:5px;font-size:9.5px;font-weight:700;letter-spacing:.12em;color:#374151;">SIGNATURE</div>
          </div>
        </div>
      </div>
    </div>

    <!-- Footer -->
    <div style="display:flex;justify-content:space-between;font-size:9px;color:#a87014;font-weight:600;letter-spacing:0.02em;">
      <span>GENERATED VIA ${esc(p.companyName.toUpperCase())}</span><span>PAGE ${p.totalPages} OF ${p.totalPages}</span>
    </div>
  </div>
</div>
`;
}
/** Standalone single-page receipt document (used by Create Receipt). */
export function buildReceiptDocumentHtml(p: ReceiptParams): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Receipt</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&display=swap" rel="stylesheet">
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Arial, sans-serif; color: #1a1a1a; font-size: 13px; background: #f4f4f4; -webkit-font-smoothing: antialiased; }
  .page { background: #fff; width: 850px; height: 1200px; margin: 24px auto; box-shadow: 0 4px 24px rgba(0,0,0,.12); border-radius: 4px; border: 12px solid #ff8c42; padding: 22px 26px; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; position: relative; }
  @media print {
    body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { box-shadow: none; margin: 0; width: 210mm !important; height: 297mm !important; border: 12px solid #ff8c42 !important; page-break-after: avoid; }
  }
</style>
</head>
<body>
${buildReceiptPageHtml(p)}
</body>
</html>`;
}

