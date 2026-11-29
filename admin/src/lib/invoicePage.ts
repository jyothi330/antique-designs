/** GST invoice PDF (Create Invoice page): one bordered sheet in the Antique Designs invoice pattern. */
import logoB64 from '../assets/logoData';
import { intInWords } from './receiptPage';
import type { PdfSettings } from './quotationPdf';
import type { Customer, Quotation } from '../types';

export interface InvoiceItem { desc: string; unitPrice: number; qty: number; }
export interface InvoicePayment { date: string; mode: string; amount: number | null; }

export interface InvoiceData {
  custName: string;
  custAddress: string;
  custEmail: string;
  custGst: string;
  destination: string;
  mode: string;
  invoiceNo: string;
  eway: string;
  /** yyyy-mm-dd */
  date: string;
  hsn: string;
  /** Total GST %, split equally into CGST and SGST. */
  gstPct: number;
  items: InvoiceItem[];
  payments: InvoicePayment[];
}

/** What the Create Invoice form fills in from a quotation (everything stays editable afterwards). */
export interface InvoicePrefill {
  custName: string;
  custAddress: string;
  custEmail: string;
  destination: string;
  hsn: string;
  gstPct: number;
  items: { desc: string; unitPrice: string; qty: string }[];
}

const numText = (n: number) => String(Math.round(n * 1e4) / 1e4);

/** One invoice line per quotation row: "<item name>\n<part : in 6mm Thickness>  Size: W-12"  X  H-24"". */
export function invoiceFromQuotation(q: Quotation, customer?: Customer | null): InvoicePrefill {
  const items: InvoicePrefill['items'] = [];
  for (const it of q.items) {
    for (const s of it.subItems) {
      const size = (s.size ?? '').trim();
      const wl = /^\s*([\d.]*)\s*"?\s*[x×*]\s*([\d.]*)\s*"?\s*$/i.exec(size);
      const sizeText = !size ? '' : wl ? `Size: W-${wl[1] || '0'}"  X  H-${wl[2] || '0'}"` : `Size: ${size}`;
      items.push({
        desc: [it.name, [s.desc, sizeText].filter(Boolean).join('  ')].filter(Boolean).join('\n'),
        unitPrice: numText(s.unitPrice),
        qty: numText(s.qty),
      });
    }
  }
  const place = (customer?.address || q.customerPlace || '').trim();
  return {
    custName: q.customerName,
    custAddress: place,
    custEmail: customer?.email ?? '',
    destination: (q.customerPlace || '').toUpperCase(),
    hsn: q.hsnCode,
    gstPct: q.gstPercent,
    items,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export const itemAmount = (it: InvoiceItem) => r2(it.unitPrice * it.qty);

export function invoiceTotals(items: InvoiceItem[], gstPct: number) {
  const subtotal = r2(items.reduce((a, it) => a + itemAmount(it), 0));
  const cgst     = r2((subtotal * gstPct) / 200);
  const sgst     = cgst;
  const total    = r2(subtotal + cgst + sgst);
  const grand    = Math.round(total);
  return { subtotal, cgst, sgst, total, grand, roundOff: r2(grand - total) };
}

/** 6600 -> "6,600", 165.5 -> "165.50" */
export const fmtMoney = (n: number) =>
  Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const title = (s: string) => s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

/** 6930 -> "Six Thousand Nine Hundred Thirty Rupees Only" */
export function amountInWords(amount: number): string {
  const total  = Math.round(Math.max(amount, 0) * 100);
  const rupees = Math.floor(total / 100);
  const paise  = total % 100;
  let out = `${title(intInWords(rupees))} Rupees`;
  if (paise > 0) out += ` And ${title(intInWords(paise))} Paise`;
  return `${out} Only`;
}

/** yyyy-mm-dd -> dd/mm/yyyy (blank stays blank) */
const fmtDate = (iso: string) => {
  const [y, m, d] = (iso || '').split('-');
  return y && m && d ? `${d}/${m}/${y}` : (iso || '');
};

function esc(v: string): string {
  return (v || '').toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
const escBr = (v: string) => esc(v).replace(/\r?\n/g, '<br>');


// -- layout ---------------------------------------------------------------------
// One border system: every cell draws only its right + bottom edge (the last cell of a row and the
// last row of the sheet drop theirs), so lines never double up. Tables use table-layout:fixed and
// content-sized rows, so heights follow the text and nothing is hard-coded.

const tbl = (cols: string[], rows: string): string =>
  `<table><colgroup>${cols.map(w => `<col style="width:${w}">`).join('')}</colgroup><tbody>${rows}</tbody></table>`;
const td = (html: string, cls = '', attrs = ''): string => `<td${cls ? ` class="${cls}"` : ''}${attrs ? ' ' + attrs : ''}>${html || '&nbsp;'}</td>`;
const tr = (cells: string, cls = ''): string => `<tr${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;

export function buildInvoicePageHtml(settings: PdfSettings, d: InvoiceData): string {
  const s = settings;
  const lines = d.items.filter(it => it.desc.trim() || it.unitPrice > 0);
  const t = invoiceTotals(lines, d.gstPct);
  const halfPct = d.gstPct / 2;

  const brand = s.companyName.split(' ');
  const first = brand[0] || 'ANTIQUE';
  const rest  = brand.slice(1).join(' ') || 'DESIGNS';

  // -- logo + title
  const logoRow = tbl(['50%', '50%'], tr(
    td(`<div class="brand"><img src="${logoB64}" alt="logo" /><div class="brandtxt">${esc(first)}<br>${esc(rest)}<div class="tag">Decorative Metal Art ...</div></div></div>`, 'logo') +
    td('<span class="doc">GST INVOICE</span>', 'r doc-cell'),
  ));

  // -- from / to
  const party = (name: string, addr: string, email: string) =>
    `<div class="b">${esc(name)}</div>${addr.trim() ? `<div>${escBr(addr)}</div>` : ''}<div class="em">E-Mail : ${esc(email)}</div>`;
  const partyRows = tbl(['50%', '50%'],
    tr(td('From :', 'b hd') + td('To :', 'b hd')) +
    tr(
      td(party(s.companyName.toUpperCase(), s.address, s.email), 'party') +
      td(party(d.custName, d.custAddress, d.custEmail), 'party'),
    ) +
    tr(td(`GST NO : ${esc(s.gstNumber)}`, 'b gst') + td(`GST NO : ${esc(d.custGst.trim() || 'URP')}`, 'b gst')),
  );

  // -- invoice info
  const infoRows = tbl(['19%', '19%', '20%', '19%', '23%'],
    tr(['DESTINATION', 'MODE OF PAYMENT', 'INVOICE NO', 'E-WAY BILL NO', 'INVOICE DATE'].map(h => td(h, 'h')).join('')) +
    tr([d.destination, d.mode, d.invoiceNo, d.eway, fmtDate(d.date)].map(v => td(esc(v), 'val')).join('')),
  );

  // -- goods
  const itemRows = lines.map((it, i) => tr(
    td(String(i + 1), 'nb item') +
    td(esc(it.desc), 'nb item l desc') +
    td(it.unitPrice > 0 ? fmtMoney(it.unitPrice) : '', 'nb item r') +
    td(it.qty > 0 ? String(it.qty) : '', 'nb item') +
    td(itemAmount(it) > 0 ? fmtMoney(itemAmount(it)) : '', 'nb item r'),
  )).join('');
  const goods = tbl(['56px', 'auto', '110px', '80px', '130px'],
    tr(['Sl No', 'DESCRIPTION OF GOODS', 'UNIT PRICE', 'QUANTITY', 'AMOUNT'].map(h => td(h, 'h')).join('')) +
    itemRows +
    tr(['', '', '', '', ''].map(c => td(c, 'pad')).join('')),
  );

  // -- totals (blank box on the left, labels + values on the right)
  const totalRows: [string, string, boolean][] = [
    ['SUB TOTAL', fmtMoney(t.subtotal), false],
    [`CGST ${halfPct} %`, fmtMoney(t.cgst), false],
    [`SGST ${halfPct} %`, fmtMoney(t.sgst), false],
    ['Round Off', Math.abs(t.roundOff) >= 0.005 ? (t.roundOff > 0 ? '+' : '') + t.roundOff.toFixed(2) : '0.00', false],
    ['GRAND TOTAL', fmtMoney(t.grand), true],
  ];
  const totals = tbl(['auto', '170px', '130px'], totalRows.map(([label, value, grand], i) => tr(
    (i === 0 ? td('', '', `rowspan="${totalRows.length}"`) : '') +
    td(label, `b${grand ? ' grand' : ''}`) + td(value, `b r${grand ? ' grand' : ''}`),
  )).join(''));

  const wordsRow = (label: string, amount: number) =>
    tbl(['100%'], tr(td(`${label} : ${esc(amountInWords(amount))}`, 'b l words')));

  // -- tax table: headers and values share one column grid
  const taxRows = tbl(['22%', '22%', '8%', '20%', '8%', '20%'],
    tr(td('HSN/SAC', 'h', 'rowspan="2"') + td('TAXABLE VALUE', 'h', 'rowspan="2"') + td('CENTRAL TAX', 'h', 'colspan="2"') + td('STATE TAX', 'h', 'colspan="2"')) +
    tr(['Rate', 'Amount', 'Rate', 'Amount'].map(h => td(h, 'h sub')).join('')) +
    tr(
      td(esc(d.hsn), 'val') + td(fmtMoney(t.subtotal), 'val') +
      td(`${halfPct}%`, 'val') + td(fmtMoney(t.cgst), 'val') +
      td(`${halfPct}%`, 'val') + td(fmtMoney(t.sgst), 'val'),
    ),
  );

  // -- payment (left) + bank (right) in one table so the heights always match
  const payCount = Math.max(3, Math.min(5, d.payments.length));
  const payLines = Array.from({ length: payCount }, (_, i) => {
    const p = d.payments[i];
    return tr(
      td(p ? fmtDate(p.date) : '', 'val') + td(p ? esc(p.mode) : '', 'val') + td(p && p.amount !== null ? fmtMoney(p.amount) : '', 'val r kr'),
    );
  }).join('');
  const bankLine = (label: string, value: string) =>
    `<div class="bk"><span class="bl">${label}</span><span class="bv">${esc(value)}</span></div>`;
  const bank = bankLine('AC NAME', s.companyName.toUpperCase()) + bankLine('AC NUMBER', s.bankAccount) +
    bankLine('IFSC Code', s.bankIfsc) + bankLine('BRANCH', s.bankBranch);
  const payBank = tbl(['20%', '24%', '18%', '38%'],
    tr(td('PAYMENT DETAILS :', 'b hd', 'colspan="3"') + td('COMPANY BANK ACCOUNT DETAILS', 'b hd')) +
    tr(td('DATE', 'h') + td('MODE', 'h') + td('AMOUNT', 'h') + td(bank, 'bank l', `rowspan="${payCount + 1}"`)) +
    payLines,
  );

  // -- declaration + signatures (two equal boxes)
  const declaration = tbl(['100%'], tr(td('Declaration : We declare that above invoice shows the actual prices of the goods described and that all particulars are true and correct', 'b decl')));
  const sign = tbl(['50%', '50%'],
    tr(td("CUSTOMER'S SEAL AND SIGNATURE", 'b nb sig top', 'rowspan="2"') + td(`FOR ${esc(s.companyName.toUpperCase())}`, 'b nb sig top')) +
    tr(td('AUTHORISED SIGNATORY', 'b nb sig bottom')),
  );

  return `<div class="page"><div class="inv">${logoRow}${partyRows}${infoRows}${goods}${totals}${wordsRow('TOTAL INVOICE AMOUNT IN WORDS', t.grand)}<div class="keep">${taxRows}${wordsRow('TOTAL TAX AMOUNT IN WORDS', t.cgst + t.sgst)}</div><div class="keep">${payBank}${declaration}${sign}</div></div></div>`;
}

/** Standalone invoice document (Create Invoice). */
export function buildInvoiceDocumentHtml(settings: PdfSettings, d: InvoiceData): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Invoice ${esc(d.invoiceNo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&display=swap" rel="stylesheet">
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Calibri, Carlito, 'Segoe UI', Arial, sans-serif; color: #111; background: #f4f4f4; -webkit-font-smoothing: antialiased; }
  .page { background: #fff; width: 850px; margin: 24px auto; padding: 22px; box-shadow: 0 4px 24px rgba(0,0,0,.12); }
  .inv { border: 2px solid #111; font-size: 12px; line-height: 16px; color: #111; }
  .inv table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; }
  .inv td { border-right: 1px solid #111; border-bottom: 1px solid #111; padding: 6px 8px; text-align: center; vertical-align: middle; overflow-wrap: anywhere; }
  .inv tr > td:last-child { border-right: 0; }
  .inv tr > td.kr:last-child { border-right: 1px solid #111; }
  .inv > .keep:last-child > table:last-child tr:last-child td { border-bottom: 0; }
  .inv td.nb { border-bottom: 0; }
  .inv .l { text-align: left; }
  .inv .r { text-align: right; padding-right: 12px; }
  .inv .b { font-weight: 700; }
  .inv .h { font-size: 11px; font-weight: 700; text-transform: uppercase; padding: 8px 6px; background: #f3f3f3; }
  .inv .sub { font-size: 10.5px; padding: 5px 6px; }
  .inv .hd { padding: 7px 8px; background: #f3f3f3; }
  .inv .val { padding: 8px 8px; }
  .inv .logo { padding: 8px 12px; }
  .inv .brand { display: flex; align-items: center; justify-content: center; gap: 12px; }
  .inv .brand img { height: 58px; width: auto; display: block; flex-shrink: 0; }
  .inv .brandtxt { font-family: 'Cinzel', Georgia, serif; font-weight: 700; letter-spacing: .06em; color: #1a1208; text-transform: uppercase; font-size: 20px; line-height: 24px; text-align: left; }
  .inv .tag { font-family: Calibri, Carlito, 'Segoe UI', Arial, sans-serif; font-size: 10px; line-height: 13px; font-style: italic; color: #6b5a2a; text-transform: none; letter-spacing: 0; font-weight: 600; margin-top: 2px; }
  .inv .doc-cell { padding-right: 18px; }
  .inv .doc { font-size: 30px; line-height: 36px; font-weight: 800; color: #857a3c; font-family: 'Arial Narrow', Arial, sans-serif; white-space: nowrap; }
  .inv .party { padding: 10px 10px; }
  .inv .em { margin-top: 2px; }
  .inv .gst { padding: 7px 8px; background: #f3f3f3; }
  .inv .item { padding: 8px 8px; vertical-align: top; }
  .inv .desc { white-space: pre-wrap; }
  .inv .pad { height: 14px; padding: 0; border-bottom: 1px solid #111; }
  .inv .grand { font-size: 14px; line-height: 20px; padding: 8px 8px; background: #eaeaea; }
  .inv .words { padding: 9px 10px; }
  .inv .bank { vertical-align: top; padding: 8px 10px; }
  .inv .bk { display: flex; gap: 6px; line-height: 22px; }
  .inv .bl { width: 84px; flex-shrink: 0; }
  .inv .bv { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .inv .decl { padding: 11px 14px; font-size: 12px; line-height: 17px; }
  .inv .sig { padding: 9px 10px; }
  .inv .sig.top { vertical-align: top; }
  .inv .sig.bottom { vertical-align: bottom; padding-top: 52px; padding-bottom: 9px; }
  .inv tr { break-inside: avoid; }
  .inv .keep { break-inside: avoid; }
  @media print {
    @page { size: A4; margin: 8mm; }
    body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { box-shadow: none; margin: 0; zoom: .85; }
  }
</style>
</head>
<body>
${buildInvoicePageHtml(settings, d)}
</body>
</html>`;
}