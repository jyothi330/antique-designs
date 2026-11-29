import type { Quotation } from '../types';
import { buildItemRowsHtml, ITEMS_TABLE_HEAD, ITEMS_TABLE_BOX, buildSpecGroups } from './pdfTable';
import logoB64 from '../assets/logoData';
import { getSettings } from './settings';
import { logActivity } from './audit';

/** Subset of AppSettings needed by the PDF */
export interface PdfSettings {
  companyName:      string;
  gstNumber:        string;
  address:          string;
  email:            string;
  bankName:         string;
  bankAccount:      string;
  bankIfsc:         string;
  bankBranch:       string;
  advancePercent:   number;
  deliveryLeadDays: number;
}

export const FALLBACK_SETTINGS: PdfSettings = {
  companyName:      'ANTIQUE DESIGNS',
  gstNumber:        '29ABTFA2399G1ZT',
  address:          '#39/1 CHANNENAHALLI, KADABAGERE POST, MAGADI MAIN ROAD, BANGALORE SOUTH - 562130',
  email:            'hello@antique-designs.com',
  bankName:         'UNION BANK OF INDIA',
  bankAccount:      '317225140000004',
  bankIfsc:         'UBIN0931721',
  bankBranch:       'CHANNENAHALLI',
  advancePercent:   75,
  deliveryLeadDays: 45,
};

/** Load PdfSettings from Firestore, falling back to hardcoded defaults */
export async function loadPdfSettings(): Promise<PdfSettings> {
  try {
    const s = await getSettings();
    if (!s) return FALLBACK_SETTINGS;
    return {
      companyName:      s.companyName      || FALLBACK_SETTINGS.companyName,
      gstNumber:        s.gstNumber        || FALLBACK_SETTINGS.gstNumber,
      address:          s.address          || FALLBACK_SETTINGS.address,
      email:            s.email            || FALLBACK_SETTINGS.email,
      bankName:         s.bankName         || FALLBACK_SETTINGS.bankName,
      bankAccount:      s.bankAccount      || FALLBACK_SETTINGS.bankAccount,
      bankIfsc:         s.bankIfsc         || FALLBACK_SETTINGS.bankIfsc,
      bankBranch:       s.bankBranch       || FALLBACK_SETTINGS.bankBranch,
      advancePercent:   s.advancePercent   ?? FALLBACK_SETTINGS.advancePercent,
      deliveryLeadDays: s.deliveryLeadDays ?? FALLBACK_SETTINGS.deliveryLeadDays,
    };
  } catch {
    return FALLBACK_SETTINGS;
  }
}

const PDF_FONT_HREF = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';

/**
 * html2canvas draws onto a canvas owned by the app page, so the PDF font (Inter) must be loaded
 * in the app page too. Otherwise the downloaded PDF falls back to Segoe UI and the text sits
 * differently from the print view. Call this before capturing pages.
 */
export async function ensurePdfFonts(): Promise<void> {
  try {
    if (!document.querySelector(`link[href="${PDF_FONT_HREF}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = PDF_FONT_HREF;
      document.head.appendChild(link);
      await new Promise<void>(resolve => {
        link.onload = () => resolve();
        link.onerror = () => resolve();
        setTimeout(resolve, 4000);
      });
    }
    await Promise.all(['400', '500', '600', '700'].map(w => document.fonts.load(`${w} 12px Inter`, 'Quotation ABC abc 123 #')));
    await document.fonts.ready;
  } catch {
    // fall back to the system font; the PDF is still generated
  }
}

function esc(v: string | number | undefined | null): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtINR(n: number): string {
  return '\u20B9' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDate(d: string | Quotation['date'] | Date | undefined): string {
  if (!d) return '--';
  if (typeof d === 'object' && 'toDate' in d) {
    const dt = (d as { toDate: () => Date }).toDate();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(dt.getDate())}-${p(dt.getMonth() + 1)}-${dt.getFullYear()}`;
  }
  if (d instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
  }
  const str = String(d).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const [y, m, day] = str.split('T')[0].split('-');
    return `${day}-${m}-${y}`;
  }
  return str;
}

export interface QuotationPdfItem {
  name: string;
  subs: Array<{
    desc: string;
    size?: string;
    unitPrice: number;
    qty: string | number;
    amount: number;
  }>;
  imageB64?: string;
}

export interface QuotationPdfOptions {
  custName: string;
  custPlace: string;
  custPhone?: string;
  qNo: string;
  hsn: string;
  qDate: string | Quotation['date'];
  qValid: string | Quotation['validUntil'];
  approvedBy: string;
  approverPhone: string;
  salesExecutive?: string;
  items: QuotationPdfItem[];
  subtotal: number;
  packing: number;
  gstPct: number;
  gstAmt: number;
  discount?: number;
  grandTotal: number;
  settings?: PdfSettings | null;
}

/** Build the complete quotation HTML document */
export function buildQuotationHtml(options: QuotationPdfOptions): string {
  const s = options.settings ?? FALLBACK_SETTINGS;
  const {
    custName,
    custPlace,
    custPhone,
    qNo,
    hsn,
    qDate,
    qValid,
    approvedBy,
    approverPhone,
    salesExecutive,
    items,
    subtotal,
    packing,
    gstPct,
    gstAmt,
    discount = 0,
    grandTotal,
  } = options;

  const itemsHtml = buildItemRowsHtml(items.map(it => ({
    name: it.name,
    subs: it.subs.map(sub => ({
      desc: sub.desc,
      size: sub.size,
      unitPrice: sub.unitPrice,
      qty: sub.qty,
      amount: sub.amount,
    })),
  })));

  const B = '#4b5563'; // clearly visible border colour (screen, print and PDF)

  const brandParts = s.companyName.split(' ');
  const firstBrand = brandParts[0] || 'ANTIQUE';
  const restBrand  = brandParts.slice(1).join(' ') || 'DESIGNS';

  // One spec card per item. The paginator (script below) picks a card size that fits the space left.
  const specCardsHtml = items.map((item, idx) => {
    const groups = buildSpecGroups({
      name: item.name,
      subs: item.subs.map(sRow => ({
        desc: sRow.desc,
        size: sRow.size,
        unitPrice: sRow.unitPrice,
        qty: sRow.qty,
        amount: sRow.amount,
      })),
    });

    return `<div data-u="card">
      <div class="ch"><span class="ci">ITEM ${idx + 1}</span><span class="cn">${esc(item.name)}</span></div>
      <div class="cb">
        <div class="im">${item.imageB64
          ? `<img src="${item.imageB64}" alt="" />`
          : `<div class="noimg">No product image</div>`}</div>
        <div class="sp">
          <div class="sph">Specifications</div>
          ${groups.map(g => `<div class="sr">
            <span class="bl">&bull;</span>
            <span class="cat">${esc(g.category)}</span>
            <span class="sz">${g.sizes.map(sz => `<span class="sl">${esc(sz.size)} &times; ${esc(sz.qty)} Nos</span>`).join('')}</span>
          </div>`).join('')}
          ${groups.length === 0 ? `<div class="sr none">No specification entries</div>` : ''}
        </div>
      </div>
    </div>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>Quotation - ${esc(qNo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  @page { size: A4; margin: 0; }
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    font-family: 'Inter', 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', Arial, sans-serif;
    color: #1f2937;
    font-size: 13px;
    font-weight: 400;
    background: #f4f4f4;
    -webkit-font-smoothing: antialiased;
  }
  .page {
    background: #fff;
    width: 210mm;
    height: 296.5mm;
    margin: 24px auto;
    box-shadow: 0 4px 24px rgba(0,0,0,.12);
    border: 12px solid #ff8c42;
    padding: 14px 22px 10px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    position: relative;
  }
  .pbody { flex: 1 1 auto; min-height: 0; overflow: hidden; }
  .pf { display: flex; justify-content: space-between; font-size: 9.5px; color: #4b5563; font-weight: 600; letter-spacing: .06em; padding-top: 6px; flex-shrink: 0; }
  .num { font-variant-numeric: tabular-nums; }
  .tb .r:last-child { border-bottom: 0 !important; }

  /* Terms & Conditions */
  .terms-h { font-size: 15px; line-height: 20px; font-weight: 800; text-transform: uppercase; color: #e85d04; letter-spacing: .08em; margin-bottom: 8px; padding-bottom: 6px; border-bottom: 2px solid #e85d04; }
  .terms .t { display: flex; font-size: 13px; font-weight: 700; color: #000; line-height: 19px; margin-bottom: 5px; }
  .terms .n { width: 20px; flex-shrink: 0; }
  .terms .x { flex: 1; min-width: 0; }

  /* Bank details + totals rows */
  .kv { display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; line-height: 20px; }
  .kv .k { color: #374151; font-weight: 500; }
  .kv .v { color: #111827; font-weight: 600; }
  .bk .k { width: 72px; flex-shrink: 0; }
  .bk .kv { justify-content: flex-start; }
  .box-h { font-size: 10.5px; line-height: 16px; font-weight: 700; text-transform: uppercase; color: #374151; letter-spacing: .08em; margin-bottom: 6px; padding-bottom: 4px; border-bottom: 1px solid ${B}; }

  /* Product specification cards */
  .sh { text-align: center; font-size: 14px; line-height: 20px; font-weight: 700; letter-spacing: .12em; color: #e85d04; text-transform: uppercase; padding: 4px 0 7px; margin-bottom: 8px; border-bottom: 1px solid ${B}; }
  .card { border: 1px solid ${B}; border-radius: 8px; overflow: hidden; background: #fff; margin-bottom: 8px; }
  .card .ch { background: #f3f4f6; padding: 7px 14px; line-height: 18px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em; color: #374151; border-bottom: 1px solid ${B}; }
  .card .ci { display: inline-block; margin-right: 12px; }
  .card .cn { font-size: 12.5px; font-weight: 700; color: #e85d04; text-transform: none; letter-spacing: 0; }
  .card .cb { display: flex; align-items: stretch; }
  .card .im { width: 240px; height: 180px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; padding: 10px; border-right: 1px solid ${B}; background: #fff; }
  .card.xl .im { width: 320px; height: 270px; }
  .card.lg .im { width: 280px; height: 225px; }
  .card.sm .im { width: 170px; height: 125px; padding: 6px; }
  .card .im img { display: block; max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; }
  .card .noimg { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; border: 1px dashed #9ca3af; border-radius: 6px; font-size: 11px; color: #6b7280; }
  .card .sp { flex: 1; min-width: 0; padding: 10px 16px; }
  .card .sph { font-size: 10px; line-height: 16px; font-weight: 700; text-transform: uppercase; color: #374151; letter-spacing: .08em; margin-bottom: 8px; padding-bottom: 4px; border-bottom: 1px solid ${B}; }
  .card .sr { display: flex; align-items: flex-start; font-size: 11.5px; line-height: 20px; color: #1f2937; }
  .card .sr.none { font-style: italic; color: #6b7280; }
  .card .bl { width: 14px; flex-shrink: 0; color: #e85d04; font-size: 12px; }
  .card .cat { flex: 1 1 0; min-width: 0; font-weight: 600; padding-right: 12px; }
  .card .sz { flex: 0 0 150px; font-weight: 500; }
  .card .sl { display: block; }
  .card.sm .ch { padding: 4px 14px; }
  .card.sm .sp { padding: 6px 14px; }
  .card.sm .sr { line-height: 17px; }

  @media print {
    html, body { background: #fff; }
    .page { box-shadow: none; border-radius: 0; margin: 0; border: 12px solid #ff8c42 !important; break-after: page; page-break-after: always; break-inside: avoid; }
    #out .page:last-child { break-after: auto; page-break-after: auto; }
  }
</style>
</head>
<body>

<!-- Source blocks (hidden); the script below flows them onto A4 pages -->
<div id="src" style="display:none">

  <!-- Header: title, brand, meta, approver, bill-to -->
  <div data-u="head">
    <div style="display:flex;align-items:center;gap:16px;margin:2px 0 10px;">
      <div style="flex:1;height:1px;background:${B};"></div>
      <h2 style="font-size:19px;line-height:26px;font-weight:600;letter-spacing:.2em;padding-left:.2em;color:#e85d04;text-transform:uppercase;margin:0;white-space:nowrap;">Quotation</h2>
      <div style="flex:1;height:1px;background:${B};"></div>
    </div>

    <div style="text-align:center;margin-bottom:8px;">
      <div style="display:flex;align-items:center;justify-content:center;gap:14px;height:48px;">
        <span style="font-size:27px;line-height:1.15;font-weight:500;letter-spacing:.16em;color:#111827;text-transform:uppercase;">${esc(firstBrand)}</span>
        <img src="${logoB64}" alt="logo" style="height:42px;width:auto;object-fit:contain;display:block;" />
        <span style="font-size:27px;line-height:1.15;font-weight:500;letter-spacing:.16em;color:#111827;text-transform:uppercase;">${esc(restBrand)}</span>
      </div>
      <div style="font-size:12.5px;line-height:1.3;color:#374151;font-weight:500;letter-spacing:.02em;margin-top:4px;">Vintage inspired decorative metal art</div>
      <div style="font-size:11px;line-height:16px;color:#111827;font-weight:700;margin-top:4px;text-align:center;text-wrap:balance;">${esc(s.address)}</div>
    </div>

    <div style="background:#f3f4f6;border-radius:6px;padding:7px 20px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;column-gap:16px;margin-bottom:6px;font-size:11px;line-height:18px;color:#374151;font-weight:500;border:1px solid ${B};">
      <div style="display:flex;align-items:center;justify-content:flex-start;gap:5px;white-space:nowrap;"><span>GST:</span><span style="color:#111827;font-weight:600;">${esc(s.gstNumber)}</span></div>
      <div style="text-align:center;font-size:12.5px;line-height:18px;font-weight:500;color:#111827;letter-spacing:0.02em;min-width:0;overflow-wrap:anywhere;"># ${esc(qNo.replace(/^#\s*/, ''))}</div>
      <div style="display:flex;align-items:center;justify-content:flex-end;gap:5px;white-space:nowrap;"><span>EMAIL:</span><span style="color:#111827;font-weight:500;">${esc(s.email)}</span></div>
    </div>

    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;border:1px solid ${B};border-radius:8px;margin-bottom:6px;overflow:hidden;background:#fff;">
      <div style="padding:6px 14px;border-right:1px solid ${B};">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#374151;letter-spacing:.08em;margin-bottom:2px;">Approved By</div>
        <div style="font-size:12.5px;font-weight:600;color:#111827;">${esc(approvedBy)} (${esc(approverPhone)})</div>
        ${salesExecutive ? `<div style="font-size:11px;font-weight:500;color:#374151;margin-top:2px;">Sales Executive: <span style="color:#111827;font-weight:600;">${esc(salesExecutive)}</span></div>` : ''}
      </div>
      <div style="padding:6px 14px;border-right:1px solid ${B};">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#374151;letter-spacing:.08em;margin-bottom:2px;">HSN Code</div>
        <div style="font-size:12.5px;font-weight:500;color:#111827;">${esc(hsn)}</div>
      </div>
      <div style="padding:6px 14px;display:flex;justify-content:space-between;gap:10px;">
        <div>
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#374151;letter-spacing:.08em;margin-bottom:2px;">Date</div>
          <div style="font-size:12.5px;font-weight:500;color:#111827;">${fmtDate(qDate)}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#374151;letter-spacing:.08em;margin-bottom:2px;">Valid Until</div>
          <div style="font-size:12.5px;font-weight:500;color:#111827;">${fmtDate(qValid)}</div>
        </div>
      </div>
    </div>

    <div style="border:1px solid ${B};border-radius:8px;padding:7px 20px;margin-bottom:8px;display:flex;align-items:center;background:#fff;gap:14px;">
      <span style="display:block;box-sizing:content-box;font-size:11.5px;line-height:14px;height:14px;padding-right:14px;border-right:1px solid ${B};font-weight:700;color:#374151;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;flex-shrink:0;">Bill To</span>
      <div style="flex:1;min-width:0;display:flex;flex-wrap:wrap;align-items:center;column-gap:24px;row-gap:2px;">
        <div style="display:flex;align-items:center;gap:6px;min-width:0;line-height:18px;"><span style="font-size:11px;font-weight:500;color:#374151;white-space:nowrap;flex-shrink:0;">NAME:</span><span style="font-size:12.5px;font-weight:600;color:#111827;overflow-wrap:anywhere;">${esc(custName.toUpperCase())}</span></div>
        <div style="display:flex;align-items:center;gap:6px;min-width:0;line-height:18px;"><span style="font-size:11px;font-weight:500;color:#374151;white-space:nowrap;flex-shrink:0;">PLACE:</span><span style="font-size:12.5px;font-weight:600;color:#111827;overflow-wrap:anywhere;">${esc(custPlace.toUpperCase())}</span></div>
        ${custPhone ? `<div style="display:flex;align-items:center;gap:6px;min-width:0;line-height:18px;"><span style="font-size:11px;font-weight:500;color:#374151;white-space:nowrap;flex-shrink:0;">PHONE:</span><span style="font-size:12.5px;font-weight:600;color:#111827;white-space:nowrap;">${esc(custPhone)}</span></div>` : ''}
      </div>
    </div>
  </div>

  <!-- Items table (rows are split across pages; header row repeats) -->
  <div data-u="table" style="${ITEMS_TABLE_BOX}">
    ${ITEMS_TABLE_HEAD}
    ${itemsHtml || '<div class="r" style="padding:16px;text-align:center;color:#6b7280;font-size:11px;">No items</div>'}
  </div>

  <!-- Bank + Totals -->
  <div data-u="totals" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">
    <div class="bk" style="border:1px solid ${B};border-radius:8px;padding:9px 14px;background:#f9fafb;">
      <div class="box-h">Bank Details</div>
      <div class="kv"><span class="k">BANK</span><span class="v">${esc(s.bankName)}</span></div>
      <div class="kv"><span class="k">A/C NO</span><span class="v num">${esc(s.bankAccount)}</span></div>
      <div class="kv"><span class="k">IFSC</span><span class="v num">${esc(s.bankIfsc)}</span></div>
      <div class="kv"><span class="k">BRANCH</span><span class="v">${esc(s.bankBranch)}</span></div>
    </div>

    <div style="border:1px solid ${B};border-radius:8px;padding:9px 14px;background:#f9fafb;display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        <div class="kv"><span class="k">SUBTOTAL</span><span class="v num">${fmtINR(subtotal)}</span></div>
        <div class="kv"><span class="k">PACKING &amp; TRANSPORT</span><span class="v num">${fmtINR(packing)}</span></div>
        <div class="kv"><span class="k">GST (${gstPct}%)</span><span class="v num">${fmtINR(gstAmt)}</span></div>
        ${discount > 0 ? `<div class="kv"><span class="k" style="color:#16a34a;">DISCOUNT</span><span class="v num" style="color:#16a34a;">- ${fmtINR(discount)}</span></div>` : ''}
      </div>
      <div style="border-top:1px solid ${B};margin-top:6px;padding-top:6px;display:flex;justify-content:space-between;align-items:center;">
        <span style="font-size:12.5px;line-height:22px;font-weight:700;color:#c2410c;letter-spacing:.04em;">GRAND TOTAL</span>
        <span class="num" style="font-size:16px;line-height:22px;font-weight:700;color:#111827;">${fmtINR(grandTotal)}</span>
      </div>
    </div>
  </div>

  <!-- Terms -->
  <div data-u="terms" class="terms" style="margin-bottom:10px;">
    <div class="terms-h">Terms &amp; Conditions</div>
    <div class="t"><span class="n">1.</span><span class="x">The delivery period is ${s.deliveryLeadDays} days from the approval date of the decorative metal artwork, subject to receipt of advance payment and templates.</span></div>
    <div class="t"><span class="n">2.</span><span class="x">${s.advancePercent}% must be paid in advance, and the remaining balance is due before delivery.</span></div>
    <div class="t"><span class="n">3.</span><span class="x">Once an order is placed, it cannot be cancelled.</span></div>
    <div class="t"><span class="n">4.</span><span class="x">We will supply the materials only. Installation/fixing must be carried out by your own carpenter.</span></div>
    <div class="t"><span class="n">5.</span><span class="x">We hope the above meets your requirements and look forward to serving you with your valued order.</span></div>
    <div class="t"><span class="n">6.</span><span class="x">Kindly issue all cheques in favour of &ldquo;${esc(s.companyName)}.&rdquo;</span></div>
  </div>
  <!-- Product specifications & images -->
  <div data-u="spechead" class="sh">Product Specifications &amp; Images</div>
  ${specCardsHtml}

  <!-- Continuation header + footer templates -->
  <div data-u="cont" style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid ${B};padding-bottom:5px;margin-bottom:10px;">
    <span style="font-size:15px;font-weight:600;letter-spacing:.2em;color:#e85d04;text-transform:uppercase;">Quotation</span>
    <span style="font-size:11.5px;font-weight:600;color:#111827;"># ${esc(qNo.replace(/^#\s*/, ''))} &middot; ${esc(custName.toUpperCase())} &middot; continued</span>
  </div>
  <div data-u="footer" class="pf"><span>GENERATED VIA ${esc(s.companyName.toUpperCase())}</span><span class="pn"></span></div>
</div>

<div id="out"></div>

<script>
(function () {
  var src = document.getElementById('src');
  var out = document.getElementById('out');
  function q(sel) { return src.querySelector(sel); }
  function qa(sel) { return Array.prototype.slice.call(src.querySelectorAll(sel)); }
  function fits(body) { return body.scrollHeight <= body.clientHeight + 1; }

  function paginate() {
    out.innerHTML = '';
    var pages = [], body = null, box = null, used = 0;

    function newPage(cont) {
      var p = document.createElement('div');
      p.className = 'page';
      body = document.createElement('div');
      body.className = 'pbody';
      var f = q('[data-u=footer]').cloneNode(true);
      f.removeAttribute('data-u');
      p.appendChild(body);
      p.appendChild(f);
      out.appendChild(p);
      pages.push(p);
      box = null;
      used = 0;
      if (cont) {
        var c = q('[data-u=cont]').cloneNode(true);
        c.removeAttribute('data-u');
        body.appendChild(c);
      }
    }

    function clone(el) {
      var c = el.cloneNode(true);
      c.removeAttribute('data-u');
      return c;
    }

    // Atomic block: stays whole, moves to a new page if it does not fit
    function place(el) {
      var c = clone(el);
      body.appendChild(c);
      if (!fits(body) && used > 0) {
        body.removeChild(c);
        newPage(true);
        body.appendChild(c);
      }
      used++;
      box = null;
    }

    newPage(false);
    place(q('[data-u=head]'));

    // Items table: rows flow across pages, the header row repeats on each page
    var tbl = q('[data-u=table]');
    var kids = Array.prototype.slice.call(tbl.children);
    var head = kids.shift();
    var groups = [], cur = [];
    kids.forEach(function (k) {
      cur.push(k);
      if (!k.getAttribute('data-keep')) { groups.push(cur); cur = []; }
    });
    if (cur.length) groups.push(cur);

    function addGroup(g) {
      var created = false;
      if (!box) {
        box = document.createElement('div');
        box.className = 'tb';
        box.setAttribute('style', tbl.getAttribute('style'));
        box.appendChild(head.cloneNode(true));
        body.appendChild(box);
        created = true;
      }
      var added = g.map(function (r) { var c = r.cloneNode(true); box.appendChild(c); return c; });
      return { created: created, added: added };
    }

    groups.forEach(function (g) {
      var r = addGroup(g);
      if (!fits(body) && used > 0) {
        if (r.created) { body.removeChild(box); }
        else { r.added.forEach(function (c) { box.removeChild(c); }); }
        newPage(true);
        addGroup(g);
      }
      used++;
    });
    box = null;

    place(q('[data-u=totals]'));
    place(q('[data-u=terms]'));

    // Specification cards: choose the largest image size that fits the space left
    var cards = qa('[data-u=card]');
    var sizes = cards.length === 1 ? ['xl', 'lg', 'md', 'sm'] : ['lg', 'md', 'sm'];
    var sh = q('[data-u=spechead]');
    cards.forEach(function (card, i) {
      function build(size) {
        var w = document.createElement('div');
        if (i === 0 || used === 0) w.appendChild(clone(sh));
        var c = clone(card);
        c.className = 'card ' + size;
        w.appendChild(c);
        return w;
      }
      function attempt() {
        for (var k = 0; k < sizes.length; k++) {
          var w = build(sizes[k]);
          body.appendChild(w);
          if (fits(body)) return true;
          body.removeChild(w);
        }
        return false;
      }
      if (!attempt()) {
        if (used > 0) newPage(true);
        if (!attempt()) body.appendChild(build('sm'));
      }
      used++;
    });

    pages.forEach(function (p, i) {
      p.querySelector('.pn').textContent = 'PAGE ' + (i + 1) + ' OF ' + pages.length;
    });
    document.documentElement.setAttribute('data-paginated', String(pages.length));
  }

  paginate();
  window.addEventListener('load', paginate);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(paginate);
})();
</script>
</body>
</html>`;
}

/** Build HTML from a saved Quotation document in Firestore */
export function buildQuotationHtmlFromDoc(q: Quotation, s: PdfSettings = FALLBACK_SETTINGS): string {
  return buildQuotationHtml({
    custName: q.customerName,
    custPlace: q.customerPlace,
    custPhone: q.customerPhone,
    qNo: q.quotationNo,
    hsn: q.hsnCode,
    qDate: q.date,
    qValid: q.validUntil,
    approvedBy: q.approvedBy,
    approverPhone: q.approverPhone,
    salesExecutive: q.salesExecutive,
    items: q.items.map(it => ({
      name: it.name,
      imageB64: it.image,
      subs: (it.subItems || []).map(sRow => ({
        desc: sRow.desc,
        size: sRow.size,
        unitPrice: sRow.unitPrice,
        qty: sRow.qty,
        amount: sRow.amount,
      })),
    })),
    subtotal: q.subtotal,
    packing: q.packingCharge,
    gstPct: q.gstPercent,
    gstAmt: q.gstAmount,
    discount: q.discount || 0,
    grandTotal: q.grandTotal,
    settings: s,
  });
}

/** Open the quotation in a new tab and trigger browser print dialog */
export async function printQuotation(q: Quotation): Promise<void> {
  void logActivity('quotation.downloaded', `${q.quotationNo} (print)`);
  const settings = await loadPdfSettings();
  const html = buildQuotationHtmlFromDoc(q, settings);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const win  = window.open(url, '_blank');
  if (!win) {
    URL.revokeObjectURL(url);
    alert('Pop-up blocked. Allow pop-ups for this site and try again.');
    return;
  }
  win.addEventListener('load', () => {
    win.focus();
    win.print();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, { once: true });
}

/** Open the quotation in a new tab for viewing only (no print dialog, no download). */
export async function previewQuotation(q: Quotation): Promise<void> {
  const settings = await loadPdfSettings();
  const html = buildQuotationHtmlFromDoc(q, settings);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const win  = window.open(url, '_blank');
  if (!win) {
    URL.revokeObjectURL(url);
    alert('Pop-up blocked. Allow pop-ups for this site and try again.');
    return;
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
