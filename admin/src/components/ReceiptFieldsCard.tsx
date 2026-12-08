import type { ReceiptFields } from '../types';

interface Props {
  value: ReceiptFields;
  onChange: (v: ReceiptFields) => void;
  /** Input / label class names used by the quotation forms */
  inp: string;
  lbl: string;
  /** Shown as the placeholder of the blank-means-automatic fields */
  autoNo: string;
  autoName: string;
  autoAmount: string;
  /** Overrides the default helper text under the title */
  description?: string;
  /** Overrides the default card title */
  title?: string;
}

const TOWARDS_OPTIONS = ['Advance Payment', 'Partial Payment', 'Full Payment'];
const PAY_MODES = ['CASH', 'CHEQUE', 'UPI', 'CREDIT CARD'];

/** "Receipt (last page of PDF)" card: the hand-filled fields printed on page 3 of the quotation PDF. */
export default function ReceiptFieldsCard({ value, onChange, inp, lbl, autoNo, autoName, autoAmount, description, title }: Props) {
  const set = (k: keyof ReceiptFields) => (e: { target: { value: string } }) =>
    onChange({ ...value, [k]: e.target.value });

  return (
    <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
      <h3 className="font-semibold text-gray-700 text-sm mb-1 pb-0">{title ?? 'Receipt (last page of the PDF)'}</h3>
      <p className="text-xs text-gray-400 mb-4 pb-3 border-b border-gray-100">
        {description ?? <>
          Receipt No. is the quotation's serial number (e.g. 017) and "Received from" follows the customer name, unless you type your own.
          Other blank fields stay as dotted lines to write in by hand.
        </>}
      </p>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className={lbl}>Receipt No.</label>
          <input type="text" value={value.no} onChange={set('no')} placeholder={autoNo.split('_')[0] || 'Serial number'} className={inp} />
        </div>
        <div>
          <label className={lbl}>Receipt Date</label>
          <input type="date" value={value.date} onChange={set('date')} className={inp} />
        </div>
        <div>
          <label className={lbl}>Received from Mr./Mrs./Ms.</label>
          <input type="text" value={value.receivedFrom} onChange={set('receivedFrom')}
            placeholder={autoName || 'Customer name'} className={inp} />
        </div>
        <div>
          <label className={lbl}>Amount received (&#8377;)</label>
          <input type="number" min="0" value={value.amount} onChange={set('amount')}
            placeholder={autoAmount} className={inp} />
        </div>
        <div>
          <label className={lbl}>By Cash / Cheque / D.D. No.</label>
          <input type="text" list="receipt-pay-modes" value={value.paymentRef} onChange={set('paymentRef')}
            placeholder="Select or type, e.g. UPI 8257272972727" className={inp} />
          <datalist id="receipt-pay-modes">
            {PAY_MODES.map(m => <option key={m} value={m} />)}
          </datalist>
        </div>
        <div>
          <label className={lbl}>Dated</label>
          <input type="date" value={value.dated} onChange={set('dated')} className={inp} />
        </div>
        <div>
          <label className={lbl}>Drawn on</label>
          <input type="text" value={value.drawnOn} onChange={set('drawnOn')} placeholder="e.g. ICICI" className={inp} />
        </div>
        <div>
          <label className={lbl}>Towards</label>
          <select value={value.towards} onChange={set('towards')} className={inp}>
            {/* a value saved earlier (e.g. "Advance") stays selectable until changed */}
            {value.towards && !TOWARDS_OPTIONS.includes(value.towards) && <option value={value.towards}>{value.towards}</option>}
            {TOWARDS_OPTIONS.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
      </div>
    </div>
  );
}
