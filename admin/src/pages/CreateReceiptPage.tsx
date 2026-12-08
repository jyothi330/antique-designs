import { useState, useEffect } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import { Timestamp } from 'firebase/firestore';
import ReceiptFieldsCard from '../components/ReceiptFieldsCard';
import Toast from '../components/ui/Toast';
import { EMPTY_RECEIPT, buildReceiptDocumentHtml } from '../lib/receiptPage';
import { loadPdfSettings } from '../lib/quotationPdf';
import { addPayment, updatePayment } from '../lib/payments';
import { useAuth } from '../contexts/AuthContext';
import type { PdfSettings } from '../lib/quotationPdf';
import type { PaymentMode, PaymentType, ReceiptFields } from '../types';

/** "Towards" dropdown text -> payment type stored on the Payments page. */
function typeFromTowards(towards: string): PaymentType {
  const t = towards.toLowerCase();
  if (t.includes('advance')) return 'advance';
  if (t.includes('partial')) return 'partial';
  if (t.includes('full'))    return 'full';
  return 'other';
}

/** Free text in "By Cash / Cheque / D.D. No." -> payment mode (best guess, 'other' when unclear). */
function modeFromRef(ref: string): PaymentMode {
  const r = ref.toLowerCase();
  if (/credit|card/.test(r)) return 'credit_card';
  if (/cheque|check|d\.?d\b/.test(r)) return 'cheque';
  if (/upi|online|gpay|phonepe|paytm/.test(r)) return 'upi';
  if (/neft/.test(r)) return 'neft';
  if (/rtgs/.test(r)) return 'rtgs';
  if (/cash/.test(r)) return 'cash';
  return 'other';
}

export default function CreateReceiptPage() {
  const { firebaseUser } = useAuth();
  const [receipt,       setReceipt]       = useState<ReceiptFields>(EMPTY_RECEIPT);
  const [pdfSettings,   setPdfSettings]   = useState<PdfSettings | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [toast,         setToast]         = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);
  // Payment record created by the last download, so downloading the same receipt again updates it instead of duplicating it
  const [saved, setSaved] = useState<{ id: string; key: string } | null>(null);

  useEffect(() => { loadPdfSettings().then(setPdfSettings); }, []);

  const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500';
  const lbl = 'block text-xs font-semibold text-gray-500 mb-1.5';

  function getHtml() {
    return buildReceiptDocumentHtml({
      companyName: pdfSettings?.companyName ?? 'ANTIQUE DESIGNS',
      address:     pdfSettings?.address ?? '',
      custName:    '',
      qNo:         '',
      amount:      0,
      totalPages:  1,
      fields:      receipt,
    });
  }

  function previewReceipt() {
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

  /** Records the receipt on the Payments page (type = Advance / Partial / Full from "Towards"). */
  async function saveToPayments(): Promise<{ msg: string; type: 'success' | 'error' | 'info' }> {
    const name = receipt.receivedFrom.trim();
    const amount = parseFloat(receipt.amount);
    if (!name || !(amount > 0)) return { msg: 'PDF downloaded. Not saved to Payments: enter "Received from" and an amount.', type: 'info' };
    if (!firebaseUser) return { msg: 'PDF downloaded. Not saved to Payments: not signed in.', type: 'error' };
    try {
      const type = typeFromTowards(receipt.towards);
      const key = `${receipt.no.trim()}|${name}`;
      const data = {
        orderId:      receipt.no.trim(),
        customerId:   '',
        customerName: name,
        amount,
        type,
        mode:         modeFromRef(receipt.paymentRef),
        status:       'received' as const,
        date:         Timestamp.fromDate(new Date(receipt.date || receipt.dated || new Date().toISOString().slice(0, 10))),
        ...(receipt.paymentRef.trim() ? { referenceNo: receipt.paymentRef.trim() } : {}),
        notes:        `Receipt: ${receipt.towards}`,
      };
      if (saved && saved.key === key) {
        await updatePayment(saved.id, data);
        return { msg: `PDF downloaded. Payment updated (${receipt.towards}).`, type: 'success' };
      }
      const id = await addPayment({ ...data, createdBy: firebaseUser.uid });
      setSaved({ id, key });
      return { msg: `PDF downloaded. Payment saved (${receipt.towards}).`, type: 'success' };
    } catch (e) {
      return { msg: 'PDF downloaded, but saving to Payments failed: ' + (e instanceof Error ? e.message : String(e)), type: 'error' };
    }
  }

  async function downloadReceipt() {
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
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, Math.min((canvas.height / canvas.width) * 210, 297));
      document.body.removeChild(iframe);

      const name = receipt.receivedFrom.trim().replace(/\s+/g, '_').toUpperCase();
      pdf.save(['RECEIPT', receipt.no.trim(), name].filter(Boolean).join('_') + '.pdf');
      setToast(await saveToPayments());
    } catch (e) {
      alert('PDF generation failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setGeneratingPdf(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto">
      <h2 className="text-xl font-bold text-gray-800 mb-5">Create Receipt</h2>
      <div className="space-y-5">
        <ReceiptFieldsCard value={receipt} onChange={setReceipt} inp={inp} lbl={lbl}
          title="Receipt"
          description="Fill in the receipt details. The amount in words is generated automatically. Blank fields stay as dotted lines to write in by hand."
          autoNo="" autoName="" autoAmount="0.00" />
        <div className="flex flex-wrap gap-3">
          <button onClick={downloadReceipt} disabled={generatingPdf}
            className="px-5 py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-blue-700 hover:opacity-90 disabled:opacity-50">
            {generatingPdf ? 'Generating PDF...' : 'Download PDF'}
          </button>
          <button onClick={previewReceipt}
            className="px-5 py-2.5 rounded-lg text-sm font-bold border border-amber-600 text-amber-700 hover:bg-amber-50 transition-colors">
            Preview &amp; Print
          </button>
        </div>
      </div>
      {toast && <Toast message={toast.msg} type={toast.type} duration={6000} onClose={() => setToast(null)} />}
    </div>
  );
}
