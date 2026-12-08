import { useState, useEffect } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { buildInvoiceDocumentHtml, invoiceFromQuotation, invoiceTotals, itemAmount, fmtMoney } from '../lib/invoicePage';
import type { InvoiceData, InvoiceItem } from '../lib/invoicePage';
import { getQuotationByNo } from '../lib/quotations';
import { getCustomer } from '../lib/customers';
import { useAuth } from '../contexts/AuthContext';
import { loadPdfSettings } from '../lib/quotationPdf';
import { useDropdownOptions } from '../lib/dropdownOptions';
import type { PdfSettings } from '../lib/quotationPdf';

const today = () => new Date().toISOString().slice(0, 10);

interface ItemRow { desc: string; unitPrice: string; qty: string; }
interface PayRow  { date: string; mode: string; amount: string; }

const EMPTY_ITEM: ItemRow = { desc: '', unitPrice: '', qty: '1' };
const EMPTY_PAY:  PayRow  = { date: '', mode: '', amount: '' };
const PAY_MODES = ['CASH', 'CHEQUE', 'UPI', 'CREDIT CARD'];

export default function CreateInvoicePage() {
  const { firebaseUser, isOwner } = useAuth();
  const { invoiceItems } = useDropdownOptions();
  const [pdfSettings,   setPdfSettings]   = useState<PdfSettings | null>(null);
  // Result of looking the invoice number up as a quotation number (`no` = the number it was for)
  const [lookup, setLookup] = useState<{ no: string; state: 'found' | 'missing' | 'error'; msg: string } | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const [custName,    setCustName]    = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custEmail,   setCustEmail]   = useState('');
  const [custGst,     setCustGst]     = useState('');

  const [invoiceNo,   setInvoiceNo]   = useState('');
  const [date,        setDate]        = useState(today());
  const [destination, setDestination] = useState('');
  const [mode,        setMode]        = useState('CASH');
  const [eway,        setEway]        = useState('N/A');
  const [hsn,         setHsn]         = useState('9403');
  const [gstPct,      setGstPct]      = useState('5');

  const [items,    setItems]    = useState<ItemRow[]>([{ ...EMPTY_ITEM }]);
  const [payments, setPayments] = useState<PayRow[]>([{ ...EMPTY_PAY }]);

  useEffect(() => { loadPdfSettings().then(setPdfSettings); }, []);

  // Typing / pasting a quotation number in "Invoice No." fills the rest of the form from that quotation.
  // Everything it fills stays editable. Non-owners can only find quotations they created (Firestore rules).
  const uid = firebaseUser?.uid;
  const typedNo = invoiceNo.trim();
  const canLookup = typedNo.length >= 6 && !!uid;
  useEffect(() => {
    if (!canLookup) return;
    const no = typedNo;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const q = await getQuotationByNo(no, isOwner ? undefined : uid);
        if (cancelled) return;
        if (!q) { setLookup({ no, state: 'missing', msg: 'No quotation found with this number. Fill the details by hand.' }); return; }
        // the customer record (if linked) has the email / full address the quotation does not carry
        const customer = q.customerId ? await getCustomer(q.customerId).catch(() => null) : null;
        if (cancelled) return;
        const p = invoiceFromQuotation(q, customer);
        setCustName(p.custName);
        setCustAddress(p.custAddress);
        setCustEmail(p.custEmail);
        setDestination(p.destination);
        setHsn(p.hsn);
        setGstPct(String(p.gstPct));
        setItems(p.items.length ? p.items : [{ ...EMPTY_ITEM }]);
        setLookup({ no, state: 'found', msg: `Filled from quotation ${q.quotationNo}` });
      } catch (e) {
        if (!cancelled) setLookup({ no, state: 'error', msg: 'Could not load the quotation: ' + (e instanceof Error ? e.message : String(e)) });
      }
    }, 500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [typedNo, canLookup, uid, isOwner]);
  // Shown under the field: the result for the number currently typed, or "looking up" until it arrives
  const lookupNote = !canLookup ? null
    : lookup && lookup.no === typedNo ? lookup
    : { no: typedNo, state: 'searching' as const, msg: 'Looking up quotation...' };

  const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500';
  const lbl = 'block text-xs font-semibold text-gray-500 mb-1.5';
  const card = 'bg-white border border-[#ede5d4] rounded-xl p-5';
  const cardTitle = 'font-semibold text-gray-700 text-sm mb-4 pb-3 border-b border-gray-100';

  const invItems: InvoiceItem[] = items.map(it => ({
    desc: it.desc, unitPrice: parseFloat(it.unitPrice) || 0, qty: parseFloat(it.qty) || 0,
  }));
  const totals = invoiceTotals(invItems.filter(it => it.desc.trim() || it.unitPrice > 0), parseFloat(gstPct) || 0);

  const setItem = (i: number, f: keyof ItemRow, v: string) =>
    setItems(p => p.map((it, idx) => idx === i ? { ...it, [f]: v } : it));
  /** Picking a ready-made description replaces the name part and keeps any "Size: ..." already typed. */
  const pickItem = (i: number, name: string) => {
    if (!name) return;
    const size = /Size:.*/is.exec(items[i].desc);
    setItem(i, 'desc', name + (size ? '  ' + size[0].trim() : '  Size: '));
  };
  const setPay = (i: number, f: keyof PayRow, v: string) =>
    setPayments(p => p.map((it, idx) => idx === i ? { ...it, [f]: v } : it));

  function getData(): InvoiceData {
    return {
      custName: custName.trim(), custAddress, custEmail: custEmail.trim(), custGst,
      destination, mode, invoiceNo: invoiceNo.trim(), eway, date, hsn,
      gstPct: parseFloat(gstPct) || 0,
      items: invItems,
      payments: payments
        .filter(p => p.date || p.mode || p.amount)
        .map(p => ({ date: p.date, mode: p.mode, amount: p.amount ? parseFloat(p.amount) || 0 : null })),
    };
  }
  const getHtml = () => buildInvoiceDocumentHtml(pdfSettings!, getData());

  function validate(): boolean {
    if (!pdfSettings) { alert('Company settings are still loading. Try again in a moment.'); return false; }
    if (!custName.trim()) { alert('Customer name is required.'); return false; }
    if (!invItems.some(it => it.unitPrice > 0 && it.qty > 0)) { alert('Add at least one item with a unit price and quantity.'); return false; }
    return true;
  }

  function previewInvoice() {
    if (!validate()) return;
    const url = URL.createObjectURL(new Blob([getHtml()], { type: 'text/html;charset=utf-8' }));
    const win = window.open(url, '_blank');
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

  async function downloadInvoice() {
    if (!validate()) return;
    setGeneratingPdf(true);
    try {
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:900px;height:1px;border:none;visibility:hidden;';
      document.body.appendChild(iframe);
      await new Promise<void>(resolve => { iframe.onload = () => resolve(); iframe.srcdoc = getHtml(); });

      const iDoc = iframe.contentDocument!;
      if (iDoc.fonts && iDoc.fonts.ready) await iDoc.fonts.ready;
      await Promise.all(Array.from(iDoc.images).map(img =>
        img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })));
      await new Promise(r => setTimeout(r, 350));

      // html2canvas paints on the app page's canvas, so the brand font must be loaded there too
      try { await Promise.all(['600', '700', '800'].map(w => document.fonts.load(w + ' 20px Cinzel', 'ANTIQUE DESIGNS'))); } catch { /* fall back to Georgia */ }

      const page = iDoc.querySelector<HTMLElement>('.page')!;
      // html2canvas measures font baselines with a 1px <img> probe added to THIS page. Tailwind's
      // preflight makes every img display:block, which pushes all text ~8px low in the PDF.
      const probeFix = document.createElement('style');
      probeFix.textContent = 'img[src^="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP"] { display: inline !important; vertical-align: baseline !important; }';
      document.head.appendChild(probeFix);
      let canvas: HTMLCanvasElement;
      try {
        canvas = await html2canvas(page, { scale: 2, useCORS: true, allowTaint: true, backgroundColor: '#ffffff', windowWidth: 900 });
      } finally {
        probeFix.remove();
      }
      document.body.removeChild(iframe);

      // Fit on one A4 page, edge to edge so the orange border reaches the page edge (shrinks only if taller)
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const margin = 0;
      let w = 210 - margin * 2;
      let h = (canvas.height / canvas.width) * w;
      if (h > 297 - margin * 2) { h = 297 - margin * 2; w = (canvas.width / canvas.height) * h; }
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', (210 - w) / 2, margin, w, h);

      const name = custName.trim().replace(/\s+/g, '_').toUpperCase();
      pdf.save(['INVOICE', invoiceNo.trim().replace(/[\\/:*?"<>|]/g, '-'), name].filter(Boolean).join('_') + '.pdf');
    } catch (e) {
      alert('PDF generation failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setGeneratingPdf(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto">
      <h2 className="text-xl font-bold text-gray-800 mb-5">Create Invoice</h2>
      <div className="space-y-5">

        {/* Customer */}
        <div className={card}>
          <h3 className={cardTitle}>Bill To</h3>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className={lbl}>Customer Name *</label>
              <input className={inp} value={custName} onChange={e => setCustName(e.target.value)} placeholder="Mr MANOJ" /></div>
            <div><label className={lbl}>Customer GST No. (blank = URP)</label>
              <input className={inp} value={custGst} onChange={e => setCustGst(e.target.value.toUpperCase())} placeholder="URP" /></div>
            <div><label className={lbl}>Address / Place</label>
              <textarea className={inp + ' resize-none'} rows={2} value={custAddress} onChange={e => setCustAddress(e.target.value)} placeholder="BANGALORE" /></div>
            <div><label className={lbl}>E-Mail</label>
              <input className={inp} type="email" value={custEmail} onChange={e => setCustEmail(e.target.value)} /></div>
          </div>
        </div>

        {/* Invoice details */}
        <div className={card}>
          <h3 className={cardTitle}>Invoice Details</h3>
          <div className="grid sm:grid-cols-3 gap-4">
            <div><label className={lbl}>Invoice No.</label>
              <input className={inp} value={invoiceNo} onChange={e => setInvoiceNo(e.target.value)} placeholder="AD_25-26_B_127" />
              {lookupNote && (
                <div className={'text-[11px] mt-1 ' + (lookupNote.state === 'found' ? 'text-green-600' : lookupNote.state === 'searching' ? 'text-gray-400' : 'text-amber-700')}>
                  {lookupNote.msg}
                </div>
              )}</div>
            <div><label className={lbl}>Invoice Date</label>
              <input className={inp} type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
            <div><label className={lbl}>Destination</label>
              <input className={inp} value={destination} onChange={e => setDestination(e.target.value.toUpperCase())} placeholder="BANGALORE" /></div>
            <div><label className={lbl}>Mode of Payment</label>
              <input className={inp} value={mode} onChange={e => setMode(e.target.value.toUpperCase())} placeholder="CASH" /></div>
            <div><label className={lbl}>E-Way Bill No.</label>
              <input className={inp} value={eway} onChange={e => setEway(e.target.value)} placeholder="N/A" /></div>
            <div><label className={lbl}>HSN / SAC</label>
              <input className={inp} value={hsn} onChange={e => setHsn(e.target.value)} /></div>
          </div>
        </div>

        {/* Items */}
        <div className={card}>
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-100">
            <h3 className="font-semibold text-gray-700 text-sm">Description of Goods</h3>
            <button onClick={() => setItems(p => [...p, { ...EMPTY_ITEM }])}
              className="text-xs text-amber-700 border border-dashed border-amber-300 rounded px-3 py-1 hover:bg-amber-50 font-medium">+ Add item</button>
          </div>
          <div className="hidden sm:grid grid-cols-12 gap-2 mb-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wide px-1">
            <div className="col-span-1">Sl</div><div className="col-span-5">Description</div>
            <div className="col-span-2">Unit price</div><div className="col-span-1">Qty</div><div className="col-span-3 text-right">Amount</div>
          </div>
          {items.map((it, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 mb-2 items-start">
              <div className="col-span-1 text-xs text-amber-600 font-bold text-center pt-2.5">{i + 1}</div>
              <div className="col-span-11 sm:col-span-5 space-y-1.5">
                <select className={inp} value="" onChange={e => pickItem(i, e.target.value)}>
                  <option value="">Select item...</option>
                  {invoiceItems.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
                <textarea className={inp + ' resize-none'} rows={2} value={it.desc}
                  onChange={e => setItem(i, 'desc', e.target.value)} placeholder='Or type: Brass Artware & Square  Size: W-5"  X  H-5"' />
              </div>
              <input type="number" min="0" className={inp + ' col-span-5 sm:col-span-2 text-right'} value={it.unitPrice}
                onChange={e => setItem(i, 'unitPrice', e.target.value)} placeholder="0" />
              <input type="number" min="0" className={inp + ' col-span-3 sm:col-span-1 text-center'} value={it.qty}
                onChange={e => setItem(i, 'qty', e.target.value)} />
              <div className="col-span-4 sm:col-span-3 flex items-center justify-end gap-2 pt-2">
                <span className="text-sm font-semibold text-gray-700">{itemAmount(invItems[i]) > 0 ? fmtMoney(itemAmount(invItems[i])) : '--'}</span>
                {items.length > 1 && (
                  <button onClick={() => setItems(p => p.filter((_, idx) => idx !== i))}
                    className="text-gray-300 hover:text-red-400 text-lg leading-none">&times;</button>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Tax + totals */}
        <div className={card}>
          <h3 className={cardTitle}>Tax &amp; Totals</h3>
          <div className="grid sm:grid-cols-2 gap-6">
            <div><label className={lbl}>Total GST (%) &mdash; split equally into CGST and SGST</label>
              <input className={inp} type="number" min="0" value={gstPct} onChange={e => setGstPct(e.target.value)} /></div>
            <div className="text-sm space-y-1">
              <div className="flex justify-between"><span className="text-gray-500">Sub total</span><span className="font-semibold">{fmtMoney(totals.subtotal)}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">CGST {(parseFloat(gstPct) || 0) / 2}%</span><span className="font-semibold">{fmtMoney(totals.cgst)}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">SGST {(parseFloat(gstPct) || 0) / 2}%</span><span className="font-semibold">{fmtMoney(totals.sgst)}</span></div>
              <div className="flex justify-between"><span className="text-gray-500">Round off</span><span className="font-semibold">{totals.roundOff.toFixed(2)}</span></div>
              <div className="flex justify-between border-t border-gray-200 pt-1 text-base"><span className="font-bold">Grand total</span><span className="font-bold text-orange-600">{fmtMoney(totals.grand)}</span></div>
            </div>
          </div>
        </div>

        {/* Payments */}
        <div className={card}>
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-100">
            <h3 className="font-semibold text-gray-700 text-sm">Payment Details <span className="font-normal text-gray-400">(optional, up to 5)</span></h3>
            {payments.length < 5 && (
              <button onClick={() => setPayments(p => [...p, { ...EMPTY_PAY }])}
                className="text-xs text-amber-700 border border-dashed border-amber-300 rounded px-3 py-1 hover:bg-amber-50 font-medium">+ Add payment</button>
            )}
          </div>
          {payments.map((p, i) => (
            <div key={i} className="grid grid-cols-12 gap-2 mb-2 items-center">
              <input className={inp + ' col-span-4'} type="date" value={p.date} onChange={e => setPay(i, 'date', e.target.value)} />
              <select className={inp + ' col-span-4'} value={p.mode} onChange={e => setPay(i, 'mode', e.target.value)}>
                <option value="">Select mode</option>
                {PAY_MODES.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              <input className={inp + ' col-span-3 text-right'} type="number" min="0" value={p.amount} placeholder="Amount" onChange={e => setPay(i, 'amount', e.target.value)} />
              <button onClick={() => setPayments(prev => prev.length > 1 ? prev.filter((_, idx) => idx !== i) : [{ ...EMPTY_PAY }])}
                className="col-span-1 text-gray-300 hover:text-red-400 text-lg leading-none">&times;</button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-3">
          <button onClick={downloadInvoice} disabled={generatingPdf}
            className="px-5 py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:opacity-90 disabled:opacity-50">
            {generatingPdf ? 'Generating PDF...' : 'Download PDF'}
          </button>
          <button onClick={previewInvoice}
            className="px-5 py-2.5 rounded-lg text-sm font-bold border border-amber-600 text-amber-700 hover:bg-amber-50 transition-colors">
            Preview &amp; Print
          </button>
        </div>
      </div>
    </div>
  );
}
