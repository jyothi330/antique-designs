/** GST invoice PDF (Create Invoice page): one orange-bordered A4 sheet in the Antique Designs invoice pattern. */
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
// Every table draws top+left on the table and right+bottom on each cell, so lines never double up.

/** 105096 -> "1,05,096.00" (the invoice sheet always shows two decimals) */
const fm2 = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const tbl = (cols: string[], rows: string, cls = ''): string =>
  `<table${cls ? ` class="${cls}"` : ''}><colgroup>${cols.map(w => `<col style="width:${w}">`).join('')}</colgroup><tbody>${rows}</tbody></table>`;
const td = (html: string, cls = '', attrs = ''): string => `<td${cls ? ` class="${cls}"` : ''}${attrs ? ' ' + attrs : ''}>${html || '&nbsp;'}</td>`;
const tr = (cells: string, cls = ''): string => `<tr${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;

/** "Pooja Door : in Brass" -> "Pooja Door: in Brass" */
const tidy = (s: string) => s.trim().replace(/\s+:/g, ':');
/** `Size: W-18"  X  H-51"` -> `Size: 18” × 51”` */
const tidySize = (s: string) => s.replace(/W-\s*([\d.]+)"?\s*[xX×]\s*H-\s*([\d.]+)"?/, '$1” × $2”');

/**
 * Goods table. Items from a quotation arrive as "<item name>\n<part>  Size: ..."; consecutive lines that
 * share the same item name are grouped under one numbered heading (1.) with lettered parts (a., b.).
 * Single-line items stay as one numbered row.
 */
function goodsRows(lines: InvoiceItem[]): string {
  const num = (it: InvoiceItem) =>
    td(it.unitPrice > 0 ? fm2(it.unitPrice) : '', 'r') + td(it.qty > 0 ? String(it.qty) : '', 'c') + td(itemAmount(it) > 0 ? fm2(itemAmount(it)) : '', 'r');
  const blank = td('') + td('') + td('');
  let rows = '';
  let n = 0;
  let i = 0;
  while (i < lines.length) {
    const parts = lines[i].desc.split('\n');
    n++;
    if (parts.length < 2) {
      rows += tr(td(`${n}.`, 'c') + td(escBr(tidy(lines[i].desc)), 'l') + num(lines[i]));
      i++;
      continue;
    }
    const name = parts[0].trim();
    rows += tr(td(`${n}.`, 'c') + td(esc(tidy(name)), 'l') + blank, 'grp');
    let k = 0;
    while (i < lines.length) {
      const p = lines[i].desc.split('\n');
      if (p.length < 2 || p[0].trim() !== name) break;
      const rest = p.slice(1).join(' ').trim();
      const m = /^(.*?)\s+(Size:.*)$/i.exec(rest);
      const part = tidy(m ? m[1] : rest);
      const size = m ? tidySize(m[2]).trim() : '';
      const letter = `${String.fromCharCode(97 + (k % 26))}.`;
      if (size) {
        rows += tr(td(letter, 'c') + td(esc(part), 'l') + blank);
        rows += tr(td('') + td(esc(size), 'l') + num(lines[i]));
      } else {
        rows += tr(td(letter, 'c') + td(esc(part), 'l') + num(lines[i]));
      }
      k++;
      i++;
    }
  }
  return rows;
}

export function buildInvoicePageHtml(settings: PdfSettings, d: InvoiceData): string {
  const s = settings;
  const lines = d.items.filter(it => it.desc.trim() || it.unitPrice > 0);
  const t = invoiceTotals(lines, d.gstPct);
  const halfPct = d.gstPct / 2;

  const brand = s.companyName.split(' ');
  const first = brand[0] || 'ANTIQUE';
  const rest  = brand.slice(1).join(' ') || 'DESIGNS';

  const head =
    `<div class="doc">INVOICE</div>` +
    `<div class="brand"><span>${esc(first.toUpperCase())}</span><img class="logo" src="${logoB64}" alt="" /><span>${esc(rest.toUpperCase())}</span></div>` +
    `<div class="tag">Vintage inspired decorative metal art</div>` +
    `<div class="addr">${esc(s.address)}</div>`;

  const strip = tbl(['32%', '38%', '30%'], tr(
    td(`GSTIN: ${esc(s.gstNumber)}`, 'strip') +
    td(`Invoice Ref: ${esc(d.invoiceNo)}`, 'strip') +
    td(`EMAIL: ${esc(s.email)}`, 'strip'),
  ));

  const nameCell = esc(d.custName) + (d.custGst.trim() ? `<div class="sm">GST: ${esc(d.custGst.trim())}</div>` : '');
  const cust = tbl(['20%', '20%', '20%', '20%', '20%'],
    tr(['NAME', 'PLACE', 'E-WAY BILL NO.', 'E-MAIL', 'INVOICE DATE'].map(h => td(h, 'h l')).join('')) +
    tr(
      td(nameCell, 'val l') + td(escBr(d.custAddress || d.destination), 'val l') + td(esc(d.eway), 'val l') +
      td(esc(d.custEmail), 'val l') + td(fmtDate(d.date), 'val l'),
    ),
  );

  const goods = tbl(['7%', '39%', '18%', '12%', '24%'],
    tr(['#', 'DESCRIPTION', 'UNIT PRICE (&#8377;)', 'QTY', 'AMOUNT (&#8377;)'].map(h => td(h, 'h c')).join('')) +
    goodsRows(lines),
    'goods',
  );

  const money = (n: number) => `&#8377; ${fm2(n)}`;
  const roundTxt = Math.abs(t.roundOff) >= 0.005
    ? `${t.roundOff < 0 ? '- ' : '+ '}&#8377; ${fm2(Math.abs(t.roundOff))}`
    : money(0);
  const bankLine = (label: string, value: string) =>
    `<div class="bk"><span class="bl">${label}</span><span class="bv">${esc(value)}</span></div>`;
  const totLine = (label: string, value: string) =>
    `<div class="tl"><span>${label}</span><b>${value}</b></div>`;
  const band = `<div class="band">` +
    `<div class="box"><div class="bt">BANK DETAILS</div>` +
    bankLine('BANK', s.bankName) + bankLine('A/C NO.', s.bankAccount) + bankLine('IFSC', s.bankIfsc) + bankLine('BRANCH', s.bankBranch) +
    `</div>` +
    `<div class="box">` +
    totLine('SUBTOTAL', money(t.subtotal)) +
    totLine(`CGST (${halfPct}%)`, money(t.cgst)) +
    totLine(`SGST (${halfPct}%)`, money(t.sgst)) +
    totLine('Round off', roundTxt) +
    `<div class="tl grand"><span>GRAND TOTAL</span><b>${money(t.grand)}</b></div>` +
    `</div></div>`;

  const words = (label: string, amount: number) => `<div class="words">${label}: ${esc(amountInWords(amount))}</div>`;

  const tax = `<div class="sect">TAX SUMMARY</div>` + tbl(['16.67%', '16.67%', '16.67%', '16.67%', '16.66%', '16.66%'],
    tr(['HSN/SAC', 'TAXABLE VALUE', 'CGST RATE', 'CGST AMOUNT', 'SGST RATE', 'SGST AMOUNT'].map(h => td(h, 'h c')).join('')) +
    tr(
      td(esc(d.hsn), 'val c') + td(fm2(t.subtotal), 'val c') +
      td(`${halfPct}%`, 'val c') + td(fm2(t.cgst), 'val c') +
      td(`${halfPct}%`, 'val c') + td(fm2(t.sgst), 'val c'),
    ),
  );

  const payCount = Math.max(1, Math.min(5, d.payments.length));
  const payRows = Array.from({ length: payCount }, (_, i) => {
    const p = d.payments[i];
    return tr(td(p ? fmtDate(p.date) : '', 'val c') + td(p ? esc(p.mode) : '', 'val c') + td(p && p.amount !== null ? fm2(p.amount) : '', 'val r'));
  }).join('');
  const pay = tbl(['33.33%', '33.33%', '33.34%'],
    tr(['DATE', 'MODE', 'AMOUNT (&#8377;)'].map(h => td(h, 'h c')).join('')) + payRows,
  );

  const decl = `<div class="decl">DECLARATION: We declare that the above invoice shows the actual prices of the goods described and that all particulars are true and correct.</div>`;
  const sign = tbl(['50%', '50%'],
    tr(td("CUSTOMER'S SEAL AND SIGNATURE", 'sig', 'rowspan="2"') + td(`FOR ${esc(s.companyName.toUpperCase())}`, 'sig')) +
    tr(td('AUTHORISED SIGNATORY', 'sig bottom')),
    'signt',
  );
  const foot = `<div class="foot">${esc(s.companyName.toUpperCase())} &nbsp;&#8226;&nbsp; INVOICE</div>`;

  return `<div class="page"><div class="inv">${head}${strip}${cust}${goods}${band}${words('TOTAL INVOICE AMOUNT IN WORDS', t.grand)}<div class="keep">${tax}${words('TOTAL TAX AMOUNT IN WORDS', t.cgst + t.sgst)}</div><div class="keep">${pay}${decl}${sign}${foot}</div></div></div>`;
}

/** Standalone invoice document (Create Invoice). */
export function buildInvoiceDocumentHtml(settings: PdfSettings, d: InvoiceData): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Invoice ${esc(d.invoiceNo)}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, 'Segoe UI', Helvetica, sans-serif; color: #26323c; background: #f4f4f4; -webkit-font-smoothing: antialiased; }
  .page { background: #fff; width: 850px; min-height: 1202px; margin: 24px auto; border: 10px solid #f5873b; padding: 24px 26px 16px; box-shadow: 0 4px 24px rgba(0,0,0,.12); }
  .inv { font-size: 11px; line-height: 15px; color: #26323c; }
  .inv .doc { text-align: center; color: #d9772b; font-size: 21px; line-height: 26px; font-weight: 700; letter-spacing: .45em; padding-left: .45em; padding-bottom: 8px; border-bottom: 2px solid #f5873b; }
  .inv .brand { display: flex; align-items: center; justify-content: center; gap: 14px; font-size: 28px; line-height: 34px; font-weight: 700; margin-top: 6px; color: #26323c; }
  .inv .brand .logo { height: 44px; width: auto; display: block; }
  .inv .tag { text-align: center; color: #6b7480; font-size: 12px; line-height: 16px; }
  .inv .addr { text-align: center; font-weight: 700; font-size: 11px; line-height: 16px; margin: 2px 0 12px; }
  .inv table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 0; border-top: 1px solid #8a949e; border-left: 1px solid #8a949e; margin-top: 18px; }
  .inv table:first-of-type { margin-top: 0; }
  .inv td { border-right: 1px solid #8a949e; border-bottom: 1px solid #8a949e; padding: 7px 9px; vertical-align: middle; overflow-wrap: anywhere; }
  .inv .c { text-align: center; }
  .inv .l { text-align: left; }
  .inv .r { text-align: right; }
  .inv .h { background: #e7ebef; font-weight: 700; font-size: 10.5px; padding: 8px 9px; }
  .inv .val { padding: 11px 9px; }
  .inv .sm { font-size: 10px; color: #57606a; margin-top: 2px; }
  .inv .strip { text-align: center; font-weight: 700; font-size: 10.5px; padding: 8px 6px; }
  .inv .goods td { padding: 8px 9px; }
  .inv .goods tr.grp td { background: #fdf3ef; color: #b4443a; font-weight: 700; }
  .inv .band { display: flex; gap: 18px; align-items: stretch; background: #f4f6f8; padding: 16px 12px; margin-top: 18px; }
  .inv .box { flex: 1; background: #fff; border: 2px solid #7d8791; padding: 9px 12px; }
  .inv .bt { font-size: 13px; line-height: 18px; font-weight: 700; padding-bottom: 6px; margin-bottom: 8px; border-bottom: 1px solid #8a949e; }
  .inv .bk { display: flex; line-height: 19px; font-size: 11.5px; }
  .inv .bl { width: 96px; flex-shrink: 0; }
  .inv .bv { flex: 1; min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
  .inv .tl { display: flex; justify-content: space-between; line-height: 19px; font-size: 11.5px; padding-right: 14px; }
  .inv .tl b { font-weight: 700; }
  .inv .tl.grand { border-top: 2px solid #8a949e; margin-top: 7px; padding-top: 8px; padding-right: 8px; color: #c4581f; font-weight: 700; font-size: 14px; line-height: 20px; }
  .inv .words { font-weight: 700; font-size: 11px; line-height: 15px; margin-top: 10px; }
  .inv .sect { color: #e07a2c; font-weight: 700; font-size: 12px; line-height: 16px; margin-top: 4px; margin-bottom: 4px; }
  .inv .keep table { margin-top: 0; }
  .inv .keep .words { margin-top: 5px; }
  .inv .keep + .keep table:first-child { margin-top: 12px; }
  .inv .decl { font-size: 10.5px; line-height: 15px; margin-top: 12px; margin-bottom: 4px; }
  .inv .sig { font-weight: 700; padding: 7px 9px; vertical-align: top; }
  .inv .sig.bottom { vertical-align: bottom; padding-top: 34px; padding-bottom: 8px; }
  .inv .foot { text-align: center; font-size: 9px; line-height: 12px; font-weight: 700; color: #8a949e; margin-top: 8px; }
  .inv tr { break-inside: avoid; }
  .inv .keep { break-inside: avoid; }
  @media print {
    @page { size: A4; margin: 0; }
    body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { box-shadow: none; margin: 0; zoom: .93; }
  }
</style>
</head>
<body>
${buildInvoicePageHtml(settings, d)}
</body>
</html>`;
}
