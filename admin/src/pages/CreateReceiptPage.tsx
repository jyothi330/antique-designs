import { useState, useEffect } from 'react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import ReceiptFieldsCard from '../components/ReceiptFieldsCard';
import { EMPTY_RECEIPT, buildReceiptDocumentHtml } from '../lib/receiptPage';
import { loadPdfSettings } from '../lib/quotationPdf';
import type { PdfSettings } from '../lib/quotationPdf';
import type { ReceiptFields } from '../types';

export default function CreateReceiptPage() {
  const [receipt,       setReceipt]       = useState<ReceiptFields>(EMPTY_RECEIPT);
  const [pdfSettings,   setPdfSettings]   = useState<PdfSettings | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);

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
      const canvas = await html2canvas(page, { scale: 2, useCORS: true, allowTaint: true, backgroundColor: '#ffffff', windowWidth: 900 });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 210, Math.min((canvas.height / canvas.width) * 210, 297));
      document.body.removeChild(iframe);

      const name = receipt.receivedFrom.trim().replace(/\s+/g, '_').toUpperCase();
      pdf.save(['RECEIPT', receipt.no.trim(), name].filter(Boolean).join('_') + '.pdf');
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
    </div>
  );
}
