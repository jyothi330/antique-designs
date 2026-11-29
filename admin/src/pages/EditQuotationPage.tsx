import { useState, useEffect, useRef, Fragment } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { useNavigate, useParams } from 'react-router-dom';
import { Timestamp } from 'firebase/firestore';
import { getQuotation, createQuotationRevision, PACKING_PCT, packingFor } from '../lib/quotations';
import { logActivity } from '../lib/audit';
import { photoToDataUrl, assertPhotosFit } from '../lib/imageUtils';
import { useAuth } from '../contexts/AuthContext';

import { useDropdownOptions } from '../lib/dropdownOptions';
import ItemNamePicker from '../components/ItemNamePicker';
import SubDescPicker from '../components/SubDescPicker';
import SizePicker from '../components/SizePicker';
import { applyPricingRules, nextUnitPrice, priceBreakdown, priceNote } from '../lib/itemOptions';
import type { ItemPick } from '../lib/itemOptions';
import type { Quotation, QuotationItem, QuotationSubItem } from '../types';
import { loadPdfSettings, buildQuotationHtml, ensurePdfFonts } from '../lib/quotationPdf';
import type { PdfSettings } from '../lib/quotationPdf';

// -- local form types ---------------------------------------------------------
// cont = an extra size under the description of the row above (same description + pricing method + shape, own size / price / qty)
// rateType = pricing method of the row, chosen after its thickness ('' = manual, no per sqft)
interface SubRow { desc: string; rateType?: string; size: string; shape: string; unitPrice: string; qty: string; cont?: boolean; amt?: string; }
interface Item   { name: string; subs: SubRow[]; imageB64: string; pick?: ItemPick; }

const EMPTY_SUB: SubRow = { desc: '', size: '', shape: '', unitPrice: '', qty: '1' };

function calcSubtotal(items: Item[]): number {
  return items.reduce((acc, item) =>
    acc + item.subs.reduce((a, s) => a + (parseFloat(s.unitPrice) || 0) * (parseFloat(s.qty) || 0), 0)
  , 0);
}

function fmtINR(n: number): string {
  return '\u20B9' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// -- Component ----------------------------------------------------------------

export default function EditQuotationPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { approvers, salesExecutives, rates, parts, thicknesses } = useDropdownOptions();
  const { id }   = useParams<{ id: string }>();

  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  const [custName,      setCustName]      = useState('');
  const [custPlace,     setCustPlace]     = useState('');
  const [qNo,           setQNo]           = useState('');
  const [hsn,           setHsn]           = useState('74199930');
  const [qDate,         setQDate]         = useState('');
  const [qValid,        setQValid]        = useState('');
  const [approvedBy,    setApprovedBy]    = useState('ABHISHEK');
  const [approverPhone, setApproverPhone] = useState('9620202221');
  const [salesExecutive, setSalesExecutive] = useState('');
  const [gstPct,        setGstPct]        = useState('5');
  const [discountCharge, setDiscountCharge] = useState('0');
  const [items,         setItems]         = useState<Item[]>([]);
  const [source,        setSource]        = useState<Quotation | null>(null); // the version being edited
  const [pdfSettings,   setPdfSettings]   = useState<PdfSettings | null>(null);

  useEffect(() => {
    loadPdfSettings().then(setPdfSettings).catch(() => {});
  }, []);

  // Load quotation from Firestore
  useEffect(() => {
    if (!id) return;
    getQuotation(id).then(q => {
      if (!q) { alert('Quotation not found'); navigate('/quotations'); return; }
      setSource(q);
      setCustName(q.customerName);
      setCustPlace(q.customerPlace);
      setQNo(q.quotationNo);
      setHsn(q.hsnCode);
      setQDate(q.date.toDate().toISOString().slice(0, 10));
      setQValid(q.validUntil.toDate().toISOString().slice(0, 10));
      setApprovedBy(q.approvedBy);
      setApproverPhone(q.approverPhone);
      setSalesExecutive(q.salesExecutive || '');
      setGstPct(String(q.gstPercent));
      setDiscountCharge(String(q.discount || 0));
      // Older quotations stored one pricing type on the item; it becomes the pricing method of each of its rows.
      const rowRate = (it: QuotationItem, s: QuotationSubItem) => s.rateType ?? it.rateType ?? '';
      setItems(q.items.map(it => ({
        name: it.name,
        imageB64: it.image ?? '',
        subs: it.subItems.map((s, k, arr) => ({
          desc: s.desc,
          rateType: rowRate(it, s),
          size: s.size ?? '',
          shape: s.shape ?? '',
          unitPrice: String(s.unitPrice),
          qty: String(s.qty),
          // same description + pricing method + shape as the row above = an extra size of that description
          cont: k > 0 && !!s.desc && s.desc === arr[k - 1].desc
            && rowRate(it, s) === rowRate(it, arr[k - 1]) && (s.shape ?? '') === (arr[k - 1].shape ?? ''),
        })),
      })));
      setLoading(false);
    }).catch(() => { alert('Failed to load quotation'); navigate('/quotations'); });
  }, [id, navigate]);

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

  // Snapshot of everything the user can change. Compared with the last saved snapshot
  // to know whether Download / Print has something new to save as a version first.
  const formSig = JSON.stringify({
    custName, custPlace, hsn, qDate, qValid, approvedBy, approverPhone, salesExecutive, gstPct, discountCharge,
    items: items.map(it => ({ name: it.name, imageB64: it.imageB64, subs: it.subs })),
  });
  const baseSig = useRef<string | null>(null);
  useEffect(() => {
    if (!loading && baseSig.current === null) baseSig.current = formSig;
  });

  function validate(): boolean {
    if (!custName.trim() || !custPlace.trim()) { alert('Customer name and place are required.'); return false; }
    if (items.length === 0) { alert('Add at least one item.'); return false; }
    return true;
  }

  /** Saves the current form as a NEW version (the old quotation stays exactly as it was). Returns the new number. */
  async function persistRevision(): Promise<string> {
    if (!source) throw new Error('Quotation is not loaded yet');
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
    const { quotationNo: newNo } = await createQuotationRevision(source.quotationNo, {
      customerId: source.customerId,
      ...(source.customerPhone ? { customerPhone: source.customerPhone } : {}),
      ...(source.receipt ? { receipt: source.receipt } : {}),
      status: source.status,
      createdBy: source.createdBy,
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
      date:       Timestamp.fromDate(new Date(qDate)),
      validUntil: Timestamp.fromDate(new Date(qValid)),
    });
    // The new version is now the one being edited, so further edits become the next version
    setSource({ ...source, quotationNo: newNo });
    setQNo(newNo);
    baseSig.current = formSig;
    return newNo;
  }

  /** For Download / Print: nothing changed -> keep the current number; changed -> save a new version first. */
  async function ensureSaved(): Promise<string | null> {
    if (formSig === baseSig.current) return qNo;
    if (!validate()) return null;
    const no = await persistRevision();
    alert(`Saved as new version ${no}. The previous quotation is kept.`);
    return no;
  }

  async function handleSave() {
    if (!source || !validate()) return;
    setSaving(true);
    try {
      const newNo = await persistRevision();
      alert(`Saved as new version ${newNo}. The previous quotation is kept.`);
      navigate('/quotations');
    } catch (e) {
      alert('Save failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally { setSaving(false); }
  }

  function getPdfHtml(no: string = qNo) {
    return buildQuotationHtml({
      custName,
      custPlace,
      qNo: no,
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

  async function previewPdf() {
    // Open the tab first (inside the click) so the pop-up blocker allows it, then save, then fill it in
    const win = window.open('', '_blank');
    if (!win) { alert('Pop-up blocked. Allow pop-ups for this site and try again.'); return; }
    try {
      const no = await ensureSaved();
      if (!no) { win.close(); return; }
      win.document.open();
      win.document.write(getPdfHtml(no));
      win.addEventListener('load', () => { win.focus(); win.print(); }, { once: true });
      win.document.close();
      void logActivity('quotation.downloaded', `${no} (print/preview)`);
    } catch (e) {
      win.close();
      alert('Save failed: ' + (e instanceof Error ? e.message : String(e)));
    }
  }

  async function downloadPdf() {
    setGeneratingPdf(true);
    try {
      const no = await ensureSaved();
      if (!no) return;
      const iframe = document.createElement('iframe');
      iframe.style.cssText = 'position:fixed;top:-9999px;left:-9999px;width:900px;height:1px;border:none;visibility:hidden;';
      document.body.appendChild(iframe);
      await new Promise<void>(resolve => { iframe.onload = () => resolve(); iframe.srcdoc = getPdfHtml(no); });
      const iDoc = iframe.contentDocument!;
      if (iDoc.fonts && iDoc.fonts.ready) {
        await iDoc.fonts.ready;
      }
      await ensurePdfFonts();
      await Promise.all(Array.from(iDoc.images).map(img => img.complete ? Promise.resolve() : new Promise(r => { img.onload = r; img.onerror = r; })));
      await new Promise(r => setTimeout(r, 350));
      const pages = Array.from(iDoc.querySelectorAll<HTMLElement>('.page'));
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      for (let i = 0; i < pages.length; i++) {
        const canvas = await html2canvas(pages[i], { scale: 2, useCORS: true, allowTaint: true, backgroundColor: '#ffffff', windowWidth: 900 });
        const imgData = canvas.toDataURL('image/jpeg', 0.95);
        if (i > 0) pdf.addPage();
        const imgH = (canvas.height / canvas.width) * 210;
        pdf.addImage(imgData, 'JPEG', 0, 0, 210, Math.min(imgH, 297));
      }
      document.body.removeChild(iframe);
      pdf.save(`${no || 'QUOTATION'}.pdf`);
      void logActivity('quotation.downloaded', no || 'QUOTATION');
    } catch (e) {
      alert('PDF failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally { setGeneratingPdf(false); }
  }

  const subAlpha = ['a','b','c','d','e','f','g','h','i','j'];
  const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500';
  const lbl = 'block text-xs font-semibold text-gray-500 mb-1.5';

  if (loading) return (
    <div className="flex items-center justify-center py-20 text-gray-400 text-sm">Loading quotation...</div>
  );

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Edit Quotation</h2>
          <p className="text-xs text-amber-700 font-mono mt-0.5">{qNo}</p>
        </div>
        <button onClick={() => navigate('/quotations')} className="text-sm text-gray-500 hover:underline">&larr; Back</button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_290px] gap-5">

        {/* -- Form -- */}
        <div className="space-y-5 min-w-0">

          {/* Customer & Meta */}
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
            <h3 className="font-semibold text-gray-700 text-sm mb-4 pb-3 border-b border-gray-100">Customer &amp; Quotation Details</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className={lbl}>Customer Name *</label>
                <input type="text" value={custName} onChange={e => setCustName(e.target.value)} placeholder="e.g. Mahadeva A S" className={inp} /></div>
              <div><label className={lbl}>Place *</label>
                <input type="text" value={custPlace} onChange={e => setCustPlace(e.target.value)} placeholder="e.g. Mysore" className={inp} /></div>
              <div><label className={lbl}>Design Req Code *</label>
                <input type="text" value={qNo} readOnly className={inp + ' opacity-60 cursor-not-allowed'} /></div>
              <div><label className={lbl}>HSN Code</label>
                <input type="text" value={hsn} onChange={e => setHsn(e.target.value)} className={inp} /></div>
              <div><label className={lbl}>Date</label>
                <input type="date" value={qDate} onChange={e => setQDate(e.target.value)} className={inp} /></div>
              <div><label className={lbl}>Valid Until</label>
                <input type="date" value={qValid} onChange={e => setQValid(e.target.value)} className={inp} /></div>
              <div><label className={lbl}>Approved By</label>
                <select value={approvedBy} className={inp}
                  onChange={e => { setApprovedBy(e.target.value); setApproverPhone(approvers.find(a => a.name === e.target.value)?.phone ?? approverPhone); }}>
                  {(approvers.some(a => a.name === approvedBy) ? approvers : [{ name: approvedBy, phone: '' }, ...approvers]).map(a => <option key={a.name} value={a.name}>{a.name}</option>)}
                </select></div>
              <div><label className={lbl}>Approver Phone</label>
                <input type="text" value={approverPhone} onChange={e => setApproverPhone(e.target.value)} className={inp} /></div>
              <div><label className={lbl}>Sales Executive</label>
                <select value={salesExecutive} onChange={e => setSalesExecutive(e.target.value)} className={inp}>
                  <option value="">Select sales executive</option>
                  {(!salesExecutive || salesExecutives.some(s => s.name === salesExecutive) ? salesExecutives : [{ name: salesExecutive, code: '' }, ...salesExecutives]).map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
                </select></div>
            </div>
          </div>

          {/* Line Items */}
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-100">
              <h3 className="font-semibold text-gray-700 text-sm">Line Items</h3>
              <button onClick={addItem} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90">
                + Add Item</button>
            </div>
            {items.length === 0 && (
              <div className="border-2 border-dashed border-gray-200 rounded-lg p-8 text-center text-sm text-gray-400 hover:border-amber-300 cursor-pointer" onClick={addItem}>
                + Click to add the first item</div>
            )}
            {items.map((item, i) => (
              <div key={i} className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-3">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-bold text-amber-700">Item {i + 1}</span>
                  <button onClick={() => removeItem(i)} className="text-gray-400 hover:text-red-500 text-sm">&times;</button>
                </div>
                <ItemNamePicker name={item.name} pick={item.pick} onChange={(pick, name) => setItemPick(i, pick, name)}
                  className="w-full border border-amber-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-amber-500" />

                {/* Photo upload */}
                <div className="mb-3">
                  {item.imageB64 ? (
                    <div className="relative inline-block">
                      <img src={item.imageB64} alt="Item" className="h-24 w-32 object-cover rounded-lg border border-amber-200" />
                      <button onClick={() => setItemImage(i, '')}
                        className="absolute -top-1.5 -right-1.5 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs hover:bg-red-600">&times;</button>
                    </div>
                  ) : (
                    <label className="flex items-center gap-2 cursor-pointer w-fit px-3 py-1.5 rounded-lg border border-dashed border-amber-300 text-xs text-amber-700 hover:bg-amber-50">
                      <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/>
                        <polyline points="21 15 16 10 5 21"/>
                      </svg>
                      Upload photo
                      <input type="file" accept="image/*" className="hidden" onChange={e => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        photoToDataUrl(file).then(d => setItemImage(i, d)).catch(err => alert(err.message));
                      }} />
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
                        <button onClick={() => removeSub(i, j)} className="text-gray-300 hover:text-red-400 text-sm">&times;</button>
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
                <button onClick={() => addSub(i)} className="text-xs text-amber-700 border border-dashed border-amber-300 rounded px-3 py-1 hover:bg-amber-50 font-medium mt-1">
                  + Add row</button>
              </div>
            ))}
          </div>

          {/* Charges */}
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
            <h3 className="font-semibold text-gray-700 text-sm mb-4 pb-3 border-b border-gray-100">Charges &amp; Tax</h3>
            <div className="grid sm:grid-cols-3 gap-4">
              <div><label className={lbl}>Packing &amp; Transport ({PACKING_PCT}% of subtotal)</label>
                <input type="text" value={fmtINR(packing)} readOnly className={inp + ' opacity-70 cursor-not-allowed'} /></div>
              <div><label className={lbl}>GST (%)</label>
                <input type="number" value={gstPct} onChange={e => setGstPct(e.target.value)} className={inp} /></div>
              <div><label className={lbl}>Discount (&#8377;)</label>
                <input type="number" value={discountCharge} onChange={e => setDiscountCharge(e.target.value)} className={inp} /></div>
            </div>
          </div>

        </div>

        {/* -- Summary panel -- */}
        <div>
          <div className="bg-white border border-[#ede5d4] rounded-xl p-5 sticky top-20">
            <h3 className="font-semibold text-gray-700 text-sm mb-4 pb-3 border-b border-gray-100">Summary</h3>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between text-gray-500"><span>Subtotal</span><span className="font-medium text-gray-800">{fmtINR(subtotal)}</span></div>
              <div className="flex justify-between text-gray-500"><span>Packing &amp; Transport</span><span className="font-medium text-gray-800">{fmtINR(packing)}</span></div>
              <div className="flex justify-between text-gray-500"><span>GST ({gstPct}%)</span><span className="font-medium text-gray-800">{fmtINR(gstAmt)}</span></div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-600 font-medium"><span>Discount</span><span>- {fmtINR(discount)}</span></div>
              )}
              <div className="h-px bg-gray-200 my-2" />
              <div className="flex justify-between font-bold text-base">
                <span className="text-gray-800">Grand Total</span>
                <span className="text-amber-700">{fmtINR(grand)}</span>
              </div>
            </div>
            <div className="mt-5 space-y-2.5">
              <button onClick={handleSave} disabled={saving}
                className="w-full py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 disabled:opacity-50">
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
              {can('quotations.download') && (
                <button onClick={downloadPdf} disabled={generatingPdf}
                  className="w-full py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:opacity-90 disabled:opacity-50">
                  {generatingPdf ? 'Generating...' : 'Download PDF'}
                </button>
              )}
              {can('quotations.download') && (
                <button onClick={previewPdf}
                  className="w-full py-2.5 rounded-lg text-sm font-bold border border-amber-600 text-amber-700 hover:bg-amber-50">
                  Preview &amp; Print
                </button>
              )}
              <button onClick={() => navigate('/quotations')}
                className="w-full py-2.5 rounded-lg text-sm font-medium text-gray-500 hover:bg-gray-50 border border-gray-200">
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
