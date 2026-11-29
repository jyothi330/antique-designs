import { useState, useEffect, Fragment } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { useNavigate, useLocation } from 'react-router-dom';
import { Timestamp } from 'firebase/firestore';
import { createQuotation, buildQuotationNo, PACKING_PCT, packingFor } from '../lib/quotations';
import { logActivity } from '../lib/audit';
import { photoToDataUrl, assertPhotosFit } from '../lib/imageUtils';

import { useDropdownOptions } from '../lib/dropdownOptions';
import ItemNamePicker from '../components/ItemNamePicker';
import SubDescPicker from '../components/SubDescPicker';
import SizePicker from '../components/SizePicker';
import { applyPricingRules, nextUnitPrice, priceBreakdown, priceNote } from '../lib/itemOptions';
import type { ItemPick } from '../lib/itemOptions';
import { useAuth } from '../contexts/AuthContext';
import type { QuotationItem, QuotationSubItem } from '../types';
import { loadPdfSettings, buildQuotationHtml, ensurePdfFonts } from '../lib/quotationPdf';
import type { PdfSettings } from '../lib/quotationPdf';

// -- local form types ---------------------------------------------------------
// cont = an extra size under the description of the row above (same description + pricing method + shape, own size / price / qty)
// rateType = pricing method of the row, chosen after its thickness ('' = manual, no per sqft)
interface SubRow { desc: string; rateType?: string; size: string; shape: string; unitPrice: string; qty: string; cont?: boolean; amt?: string; }
interface Item   { name: string; subs: SubRow[]; imageB64: string; pick?: ItemPick; }

const EMPTY_SUB: SubRow = { desc: '', size: '', shape: '', unitPrice: '', qty: '1' };

const VALID_DAYS = 28;

function toLocalISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return toLocalISO(new Date(y, m - 1, d + days));
}

function calcSubtotal(items: Item[]): number {
  return items.reduce((acc, item) =>
    acc + item.subs.reduce((a, s) => a + (parseFloat(s.unitPrice) || 0) * (parseFloat(s.qty) || 0), 0)
  , 0);
}

function fmtINR(n: number): string {
  return '\u20B9' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}


// -- Component ----------------------------------------------------------------

export default function CreateQuotationPage() {
  const navigate    = useNavigate();
  const location    = useLocation();
  const { firebaseUser, can } = useAuth();
  const { approvers, salesExecutives, rates, parts, thicknesses } = useDropdownOptions();

  const locState = (location.state || {}) as { customerName?: string; customerPlace?: string; customerId?: string };

  const [custName,  setCustName]  = useState(locState.customerName  || '');
  const [custPlace, setCustPlace] = useState(locState.customerPlace || '');
  const [customerId]              = useState(locState.customerId    || '');

  const [serial, setSerial] = useState('024'); // Design Req Code - only this starting number is typed by hand
  const [hsn,           setHsn]           = useState('74199930');
  const [qDate,         setQDate]         = useState(() => toLocalISO(new Date()));
  const [qValid,        setQValid]        = useState(() => addDaysISO(toLocalISO(new Date()), VALID_DAYS));
  const [approvedBy,    setApprovedBy]    = useState('ABHISHEK');
  const [approverPhone, setApproverPhone] = useState('9620202221');
  const [salesExecutive, setSalesExecutive] = useState('');
  const [gstPct,        setGstPct]        = useState('5');
  const [discountCharge, setDiscountCharge] = useState('0');
  const [items,         setItems]         = useState<Item[]>([]);
  const [saving,        setSaving]        = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [savedNo,       setSavedNo]       = useState<string | null>(null); // set once saved to Firestore
  const [pdfSettings,   setPdfSettings]   = useState<PdfSettings | null>(null);

  // Load Settings from Firestore to pre-fill defaults and use in PDF
  useEffect(() => {
    loadPdfSettings().then(s => {
      setPdfSettings(s);
      // Pre-fill form defaults from Settings (only on first mount)
      setHsn(p => p === '74199930' ? s.companyName ? '74199930' : p : p);
      setGstPct('5');
    });
  }, []);

  const serialNum = parseInt(serial, 10);
  const dateOk = !Number.isNaN(new Date(qDate).getTime());
  const qNo = Number.isNaN(serialNum) || !dateOk ? '' : buildQuotationNo(
    serialNum, new Date(qDate), salesExecutive, custPlace, custName,
    salesExecutives.find(s => s.name === salesExecutive)?.code,
  );
  const qNoSuffix = qNo.replace(/^\d+/, ''); // _26-27_LA_MYS_NAME - built automatically

  const subtotal = calcSubtotal(items);
  const packing  = packingFor(subtotal);
  const discount = parseFloat(discountCharge) || 0;
  const gstAmt   = subtotal * (parseFloat(gstPct) || 0) / 100;
  const grand    = subtotal + packing + gstAmt - discount;

  function addItem()             { setItems(p => [...p, { name: '', subs: [{ ...EMPTY_SUB }], imageB64: '' }]); }
  function removeItem(i: number) { setItems(p => p.filter((_, idx) => idx !== i)); }
  function setItemPick(i: number, pick: ItemPick, name: string) {
    setItems(p => p.map((it, idx) => idx !== i ? it : {
      ...it, pick, name,
      subs: it.subs.map(s => ({ ...s, unitPrice: nextUnitPrice(s, s.rateType, name, rates, parts, thicknesses) })),
    }));
  }
  function setItemImage(i: number, b64: string) {
    setItems(p => p.map((it, idx) => idx === i ? { ...it, imageB64: b64 } : it));
  }
  function addSub(i: number) {
    setItems(p => p.map((it, idx) => idx === i ? { ...it, subs: [...it.subs, { ...EMPTY_SUB }] } : it));
  }
  function removeSub(i: number, j: number) {
    setItems(p => p.map((it, idx) => {
      if (idx !== i) return it;
      const subs = it.subs.filter((_, si) => si !== j);
      // the first size of a description was removed: the next size becomes the one that holds the description
      if (!it.subs[j]?.cont && subs[j]?.cont) subs[j] = { ...subs[j], cont: false };
      return { ...it, subs };
    }));
  }
  /** Another width x length under the same description (and shape) as row j, placed after that description's last size. */
  function addSize(i: number, j: number) {
    setItems(p => p.map((it, idx) => {
      if (idx !== i) return it;
      let at = j + 1;
      while (it.subs[at]?.cont) at++;
      const src = it.subs[j];
      const extra: SubRow = { ...EMPTY_SUB, desc: src.desc, rateType: src.rateType, shape: src.shape, cont: true };
      return { ...it, subs: [...it.subs.slice(0, at), extra, ...it.subs.slice(at)] };
    }));
  }
  function setSub(i: number, j: number, field: Exclude<keyof SubRow, 'cont'>, v: string) {
    setItems(p => p.map((it, idx) => {
      if (idx !== i) return it;
      // description / pricing method / shape are shared with the extra sizes right below the row
      let end = j;
      if (field === 'desc' || field === 'rateType' || field === 'shape') while (it.subs[end + 1]?.cont) end++;
      return { ...it, subs: it.subs.map((s, si) => {
        if (si < j || si > end) return s;
        const next = { ...s, [field]: v };
        // Amount typed by hand: the unit price follows (amount / qty)
        if (field === 'amt') {
          const q = parseFloat(s.qty) || 1;
          const a = parseFloat(v);
          next.unitPrice = Number.isFinite(a) && a > 0 ? String(Math.round((a / q) * 1e6) / 1e6) : '';
          return next;
        }
        // Solid / Grill per sqft: unit price = rate (material + thickness + pricing method) x area in sq ft (shape + size).
        // Manual pricing never calculates. Qty is not part of it: amount = unit price x qty is worked out wherever it is shown.
        if (field !== 'unitPrice' && field !== 'qty') {
          return applyPricingRules(next, field, it.name, rates, parts, thicknesses);
        }
        return next;
      }) };
    }));
  }

  /** Validates the form; returns true if OK (alerts otherwise). */
  function validateForm(): boolean {
    if (!custName.trim() || !custPlace.trim()) {
      alert('Customer name and place are required.');
      return false;
    }
    if (!qNo) { alert('Design Req Code (starting number) is required.'); return false; }
    if (items.length === 0) { alert('Add at least one line item.'); return false; }
    return true;
  }

  /** Persists the quotation to Firestore once; later calls return the saved number. */
  async function persistQuotation(): Promise<string> {
    if (savedNo) return savedNo;
    assertPhotosFit(items.map(it => it.imageB64));
    const qItems: QuotationItem[] = items.map(it => ({
      name: it.name,
      ...(it.imageB64 ? { image: it.imageB64 } : {}),
      subItems: it.subs.map(s => {
        const up = parseFloat(s.unitPrice) || 0;
        const q  = parseFloat(s.qty) || 0;
        return { desc: s.desc, size: s.size, ...(s.rateType ? { rateType: s.rateType } : {}), ...(s.shape ? { shape: s.shape } : {}), unitPrice: up, qty: q, amount: up * q } as QuotationSubItem;
      }),
    }));
    const { quotationNo } = await createQuotation({
      customerId: customerId || '',
      customerName: custName.trim(),
      customerPlace: custPlace.trim(),
      hsnCode: hsn,
      items: qItems,
      subtotal,
      packingCharge: packing,
      gstPercent: parseFloat(gstPct) || 0,
      gstAmount: gstAmt,
      discount,
      grandTotal: grand,
      approvedBy,
      approverPhone,
      salesExecutive,
      status: 'pending',
      date:       Timestamp.fromDate(new Date(qDate)),
      validUntil: Timestamp.fromDate(new Date(qValid)),
      createdBy: firebaseUser!.uid,
    }, serialNum);
    setSavedNo(quotationNo);
    return quotationNo;
  }

  async function saveQuotation() {
    if (!validateForm()) return;
    setSaving(true);
    try {
      const quotationNo = await persistQuotation();
      alert(`Quotation ${quotationNo} saved!`);
      navigate('/quotations');
    } catch (e) {
      alert('Save failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  function getPdfHtml() {
    return buildQuotationHtml({
      custName,
      custPlace,
      qNo,
      hsn,
      qDate,
      qValid,
      approvedBy,
      approverPhone,
      salesExecutive,
      items: items.map(it => ({
        name: it.name,
        imageB64: it.imageB64,
        subs: it.subs.map(s => {
          const up = parseFloat(s.unitPrice) || 0;
          const q  = parseFloat(s.qty) || 0;
          return { desc: s.desc, size: s.size, unitPrice: up, qty: s.qty, amount: up * q };
        }),
      })),
      subtotal,
      packing,
      gstPct: parseFloat(gstPct) || 0,
      gstAmt,
      discount,
      grandTotal: grand,
      settings: pdfSettings,
    });
  }

  function previewPdf() {
    const html = getPdfHtml();
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url  = URL.createObjectURL(blob);
    const win  = window.open(url, '_blank');
    if (!win) {
      URL.revokeObjectURL(url);
      alert('Pop-up blocked. Allow pop-ups for this site and try again.');
      return;
    }
    void logActivity('quotation.downloaded', `${savedNo || custName.trim() || 'new quotation'} (print/preview)`);
    win.addEventListener('load', () => {
      win.focus();
      win.print();
      // revoke after a delay to allow the print dialog to open
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }, { once: true });
  }

  async function downloadPdf() {
    if (!validateForm()) return;
    setGeneratingPdf(true);
    try {
      const html = getPdfHtml();

      // Render the HTML in a hidden off-screen iframe
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:900px;height:1px;border:none;visibility:hidden;';
      document.body.appendChild(iframe);

      await new Promise<void>(resolve => {
        iframe.onload = () => resolve();
        iframe.srcdoc = html;
      });

      // Wait for images (logo) and fonts to load inside iframe
      const iDoc = iframe.contentDocument!;
      if (iDoc.fonts && iDoc.fonts.ready) {
        await iDoc.fonts.ready;
      }
      await ensurePdfFonts();
      await Promise.all(
        Array.from(iDoc.images).map(img =>
          img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })
        )
      );

      // Give a short paint settle
      await new Promise(r => setTimeout(r, 350));

      const pages = Array.from(iDoc.querySelectorAll<HTMLElement>('.page'));
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const A4_W = 210;
      const A4_H = 297;

      for (let i = 0; i < pages.length; i++) {
        const canvas = await html2canvas(pages[i], {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          backgroundColor: '#ffffff',
          windowWidth: 900,
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        const imgW = A4_W;
        const imgH = (canvas.height / canvas.width) * A4_W;

        if (i > 0) pdf.addPage();

        // Match exact A4 page size
        if (imgH <= A4_H) {
          pdf.addImage(imgData, 'JPEG', 0, 0, imgW, imgH);
        } else {
          pdf.addImage(imgData, 'JPEG', 0, 0, imgW, A4_H);
        }
      }

      document.body.removeChild(iframe);

      const filename = [
        custName.trim().replace(/\s+/g, '_').toUpperCase() || 'QUOTATION',
        custPlace.trim().replace(/\s+/g, '_').toUpperCase() || '',
        new Date(qDate).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' }).replace(/ /g, ''),
      ].filter(Boolean).join('_') + '.pdf';

      pdf.save(filename);
      void logActivity('quotation.downloaded', savedNo || filename);

      // Also save the quotation record (only once, even if downloaded again)
      if (!savedNo) {
        try {
          const no = await persistQuotation();
          alert(`PDF downloaded and quotation ${no} saved!`);
        } catch (e) {
          alert('PDF downloaded, but saving the quotation failed: ' + (e instanceof Error ? e.message : String(e)));
        }
      }
    } catch (e) {
      alert('PDF generation failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setGeneratingPdf(false);
    }
  }

  const subAlpha = ['a','b','c','d','e','f','g','h','i','j'];
  const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500';
  const lbl = 'block text-xs font-semibold text-gray-500 mb-1.5';

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-xl font-bold text-gray-800">Create Quotation</h2>
        <button onClick={() => navigate('/quotations')} className="text-sm text-gray-500 hover:underline">&larr; Back</button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_290px] gap-5">

        {/* -- Form -- */}
        <div className="space-y-5 min-w-0">

          {/* Customer & Meta */}
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
            <h3 className="font-semibold text-gray-700 text-sm mb-4 pb-3 border-b border-gray-100">
              Customer &amp; Quotation Details
            </h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className={lbl}>Customer Name *</label>
                <input type="text" value={custName} onChange={e => setCustName(e.target.value)}
                  placeholder="e.g. Mahadeva A S" className={inp} />
              </div>
              <div>
                <label className={lbl}>Place *</label>
                <input type="text" value={custPlace} onChange={e => setCustPlace(e.target.value)}
                  placeholder="e.g. Mysore" className={inp} />
              </div>
              <div>
                <label className={lbl}>Design Req Code *</label>
                <div className={inp + ' flex items-center focus-within:border-amber-500 !p-0 overflow-hidden'}>
                  <input type="text" inputMode="numeric" value={serial}
                    onChange={e => setSerial(e.target.value.replace(/\D/g, ''))}
                    placeholder="024" size={Math.max(serial.length, 3)}
                    className="bg-transparent pl-3 py-2 text-sm font-mono font-semibold text-gray-800 outline-none" />
                  <span className="pr-3 py-2 text-sm font-mono text-gray-500 break-all">{qNoSuffix}</span>
                </div>
              </div>
              <div>
                <label className={lbl}>HSN Code</label>
                <input type="text" value={hsn} onChange={e => setHsn(e.target.value)}
                  placeholder="74199930" className={inp} />
              </div>
              <div>
                <label className={lbl}>Date</label>
                <input type="date" value={qDate} className={inp}
                  onChange={e => {
                    setQDate(e.target.value);
                    if (e.target.value) setQValid(addDaysISO(e.target.value, VALID_DAYS));
                  }} />
              </div>
              <div>
                <label className={lbl}>Valid Until</label>
                <input type="date" value={qValid} onChange={e => setQValid(e.target.value)} className={inp} />
              </div>
              <div>
                <label className={lbl}>Approved By</label>
                <select value={approvedBy} className={inp}
                  onChange={e => { setApprovedBy(e.target.value); setApproverPhone(approvers.find(a => a.name === e.target.value)?.phone ?? ''); }}>
                  {(approvers.some(a => a.name === approvedBy) ? approvers : [{ name: approvedBy, phone: '' }, ...approvers]).map(a => <option key={a.name} value={a.name}>{a.name}</option>)}
                </select>
              </div>
              <div>
                <label className={lbl}>Approver Phone</label>
                <input type="text" value={approverPhone} onChange={e => setApproverPhone(e.target.value)} className={inp} />
              </div>
              <div>
                <label className={lbl}>Sales Executive</label>
                <select value={salesExecutive} onChange={e => setSalesExecutive(e.target.value)} className={inp}>
                  <option value="">Select sales executive</option>
                  {salesExecutives.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Line Items */}
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-100">
              <h3 className="font-semibold text-gray-700 text-sm">Line Items</h3>
              <button onClick={addItem}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90">
                + Add Item
              </button>
            </div>

            {items.length === 0 && (
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-8 text-center text-sm text-gray-400 hover:border-amber-300 cursor-pointer transition-colors"
                onClick={addItem}>
                + Click to add the first item
              </div>
            )}

            {items.map((item, i) => (
              <div key={i} className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-3">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-amber-700">Item {i + 1}</span>
                  <button onClick={() => removeItem(i)} className="text-gray-400 hover:text-red-500 text-sm leading-none">&times;</button>
                </div>
                <ItemNamePicker name={item.name} pick={item.pick} onChange={(pick, name) => setItemPick(i, pick, name)}
                  className="w-full border border-amber-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-amber-500" />

                {/* Photo upload */}
                <div className="mb-3">
                  {item.imageB64 ? (
                    <div className="relative inline-block">
                      <img src={item.imageB64} alt="Item" className="h-24 w-32 object-cover rounded-lg border border-amber-200" />
                      <button
                        onClick={() => setItemImage(i, '')}
                        className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs leading-none hover:bg-red-600"
                        title="Remove photo"
                      >&times;</button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 cursor-pointer w-fit px-3 py-1.5 rounded-lg border border-dashed border-amber-300 text-xs text-amber-700 hover:bg-amber-50 transition-colors">
                      <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/>
                        <polyline points="21 15 16 10 5 21"/>
                      </svg>
                      Upload photo
                      <input type="file" accept="image/*" className="hidden"
                        onChange={e => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          photoToDataUrl(file).then(d => setItemImage(i, d)).catch(err => alert(err.message));
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-2 mb-1.5 text-xs font-semibold text-gray-400 uppercase tracking-wide px-1">
                  <div className="col-span-1"></div>
                  <div className="col-span-4">Description</div>
                  <div className="col-span-3">Width &times; Length (inches)</div>
                  <div className="col-span-2">Unit &#8377;</div>
                  <div className="col-span-1">Qty</div>
                  <div className="col-span-2 text-right">Amt</div>
                </div>

                {item.subs.map((sub, j) => {
                  const amt = (parseFloat(sub.unitPrice) || 0) * (parseFloat(sub.qty) || 0);
                  const brk = priceBreakdown(sub, sub.rateType, item.name, rates, parts, thicknesses);
                  const groupNo = item.subs.slice(0, j + 1).filter(s => !s.cont).length - 1;
                  const lastOfGroup = !item.subs[j + 1]?.cont;
                  return (
                    <Fragment key={j}>
                    <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-2 mb-2 items-center">
                      <div className="col-span-1 text-xs text-amber-600 font-bold text-center">{sub.cont ? '' : (subAlpha[groupNo] ?? groupNo + 1) + '.'}</div>
                      {sub.cont
                        ? <div className="col-span-4 text-[11px] text-gray-400 pl-2">same description &mdash; another size</div>
                        : <SubDescPicker desc={sub.desc} onChange={v => setSub(i, j, 'desc', v)}
                          rateType={sub.rateType} onRateTypeChange={v => setSub(i, j, 'rateType', v)}
                          shape={sub.shape} onShapeChange={v => setSub(i, j, 'shape', v)}
                        className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-amber-400" />}
                      <SizePicker size={sub.size} hint={sub.rateType ? priceNote(brk, sub.shape) : undefined} onChange={v => setSub(i, j, 'size', v)}
                        className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-amber-400" />
                      <input type="number" className="col-span-2 border border-gray-200 rounded px-2 py-1.5 text-xs bg-white text-right focus:outline-none focus:border-amber-400"
                        value={sub.unitPrice} onChange={e => setSub(i, j, 'unitPrice', e.target.value)} placeholder="0" />
                      <input type="number" className="col-span-1 border border-gray-200 rounded px-2 py-1.5 text-xs bg-white text-center focus:outline-none focus:border-amber-400"
                        value={sub.qty} onChange={e => setSub(i, j, 'qty', e.target.value)} min="1" />
                      <div className="col-span-2 flex items-center justify-between gap-1">
                        <input type="text" inputMode="decimal" placeholder="0"
                          className="min-w-0 flex-1 border border-gray-200 rounded px-1 py-1.5 text-xs font-semibold text-gray-700 text-right bg-white focus:outline-none focus:border-amber-400"
                          value={sub.amt !== undefined && Math.abs((parseFloat(sub.amt) || 0) - amt) < 0.01
                            ? sub.amt
                            : (amt > 0 ? String(Math.round(amt * 100) / 100) : '')}
                          onChange={e => setSub(i, j, 'amt', e.target.value.replace(/[^\d.]/g, ''))} />
                        <button onClick={() => removeSub(i, j)} className="text-gray-300 hover:text-red-400 text-sm leading-none">&times;</button>
                      </div>
                    </div>
                    {lastOfGroup && sub.desc && (
                      <div className="grid grid-cols-[repeat(13,minmax(0,1fr))] gap-2 mb-2 -mt-1">
                        <button onClick={() => addSize(i, j)} className="col-start-2 col-span-4 justify-self-start text-xs text-amber-700 border border-dashed border-amber-300 rounded px-3 py-1 hover:bg-amber-50 font-medium">
                          + Add size
                        </button>
                      </div>
                    )}
                    </Fragment>
                  );
                })}

                <button onClick={() => addSub(i)}
                  className="text-xs text-amber-700 border border-dashed border-amber-300 rounded px-3 py-1 hover:bg-amber-50 font-medium mt-1">
                  + Add row
                </button>
              </div>
            ))}
          </div>

          {/* Charges */}
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
            <h3 className="font-semibold text-gray-700 text-sm mb-4 pb-3 border-b border-gray-100">Charges &amp; Tax</h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label className={lbl}>Packing &amp; Transport ({PACKING_PCT}% of subtotal)</label>
                <input type="text" value={fmtINR(packing)} readOnly className={inp + ' opacity-70 cursor-not-allowed'} />
              </div>
              <div>
                <label className={lbl}>GST (%)</label>
                <input type="number" value={gstPct} onChange={e => setGstPct(e.target.value)} className={inp} />
              </div>
              <div>
                <label className={lbl}>Discount (&#8377;)</label>
                <input type="number" value={discountCharge} onChange={e => setDiscountCharge(e.target.value)} className={inp} />
              </div>
            </div>
          </div>

        </div>

        {/* -- Summary panel -- */}
        <div>
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5 sticky top-20">
            <h3 className="font-semibold text-gray-700 text-sm mb-4 pb-3 border-b border-gray-100">Summary</h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-gray-500">
                <span>Subtotal</span><span className="font-medium text-gray-800">{fmtINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-gray-500">
                <span>Packing &amp; Transport</span><span className="font-medium text-gray-800">{fmtINR(packing)}</span>
              </div>
              <div className="flex justify-between text-gray-500">
                <span>GST ({gstPct}%)</span><span className="font-medium text-gray-800">{fmtINR(gstAmt)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium">
                  <span>Discount</span><span>- {fmtINR(discount)}</span>
                </div>
              )}
              <div className="h-px bg-gray-200 my-2" />
              <div className="flex justify-between font-bold text-base">
                <span className="text-gray-800">Grand Total</span>
                <span className="text-amber-700">{fmtINR(grand)}</span>
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              <button onClick={saveQuotation} disabled={saving}
                className="w-full py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Quotation'}
              </button>
              {can('quotations.download') && (
                <button onClick={downloadPdf} disabled={generatingPdf}
                  className="w-full py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:opacity-90 transition-colors disabled:opacity-50">
                  {generatingPdf ? 'Generating PDF...' : 'Download PDF'}
                </button>
              )}
              {can('quotations.download') && (
                <button onClick={previewPdf}
                  className="w-full py-2.5 rounded-lg text-sm font-bold border border-amber-600 text-amber-700 hover:bg-amber-50 transition-colors">
                  Preview &amp; Print
                </button>
              )}
              <button onClick={() => navigate('/quotations')}
                className="w-full py-2.5 rounded-lg text-sm font-medium text-gray-500 hover:bg-gray-50 border border-gray-200 transition-colors">
                Cancel
              </button>
            </div>

            <div className="mt-4 bg-gray-50 rounded-lg p-3 text-xs text-gray-400 leading-relaxed">
              <strong className="text-gray-600">Terms applied:</strong><br/>
              45-day delivery &middot; 75% advance &middot; No cancellation &middot; Customer installs
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
