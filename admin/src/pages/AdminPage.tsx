import { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import AdminPasswordGate from '../components/AdminPasswordGate';
import { DEFAULT_OPTIONS, loadDropdownOptions, saveDropdownOptions } from '../lib/dropdownOptions';
import { RATE_TYPES, rateKey } from '../lib/itemOptions';
import type { DropdownOptions } from '../lib/dropdownOptions';

// -- Section config -----------------------------------------------------------
// To add another dropdown in future: add its list to DropdownOptions (lib/dropdownOptions.ts),
// then add one entry here.

type StringListKey = 'itemTypes' | 'materials' | 'finishes' | 'parts' | 'thicknesses' | 'invoiceItems';

interface PairSection {
  kind: 'pair';
  key: 'approvers' | 'salesExecutives';
  title: string;
  hint: string;
  nameLabel: string;
  extraKey: 'phone' | 'code';
  extraLabel: string;
  extraPlaceholder: string;
}
interface ListSection {
  kind: 'list';
  key: StringListKey;
  title: string;
  hint: string;
  placeholder: string;
}
type Section = PairSection | ListSection;

const SECTIONS: Section[] = [
  { kind: 'pair', key: 'approvers', title: 'Approved By', hint: 'Names in the "Approved By" dropdown, with the phone number printed next to each.',
    nameLabel: 'Name', extraKey: 'phone', extraLabel: 'Phone', extraPlaceholder: '9876543210' },
  { kind: 'pair', key: 'salesExecutives', title: 'Sales Executives', hint: 'The 2-letter code goes into the quotation number (e.g. LA for Lakshmi).',
    nameLabel: 'Name', extraKey: 'code', extraLabel: 'Code', extraPlaceholder: 'LA' },
  { kind: 'list', key: 'itemTypes',   title: 'Items',     hint: 'First dropdown on a line item (e.g. Pooja Door).', placeholder: 'e.g. Main Door' },
  { kind: 'list', key: 'materials',   title: 'Materials', hint: 'Second dropdown on a line item.',                 placeholder: 'e.g. Brass Metal Casting' },
  { kind: 'list', key: 'finishes',    title: 'Finishes',  hint: 'Third dropdown on a line item.',                  placeholder: 'e.g. With Antique Finish' },
  { kind: 'list', key: 'parts',       title: 'Sub-item Descriptions', hint: 'Description dropdown on each sub-item row (e.g. Borders).', placeholder: 'e.g. Pillars' },
  { kind: 'list', key: 'thicknesses', title: 'Thickness', hint: 'Thickness dropdown shown after a description is chosen.',   placeholder: 'e.g. 6mm' },
  { kind: 'list', key: 'invoiceItems', title: 'Invoice Items', hint: 'Descriptions offered in the "Description of Goods" dropdown on Create Invoice.', placeholder: 'e.g. Brass Artware & Round' },
];

const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500';

function StringListEditor({ section, items, onChange }: {
  section: ListSection; items: string[]; onChange: (next: string[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    if (items.some(i => i.toLowerCase() === v.toLowerCase())) { alert(`"${v}" is already in the list.`); return; }
    onChange([...items, v]);
    setDraft('');
  };
  return (
    <>
      <ul className="divide-y divide-gray-100 mb-3">
        {items.map((it, i) => (
          <li key={it + i} className="flex items-center gap-2 py-1.5">
            <span className="flex-1 text-sm text-gray-800">{it}</span>
            <button type="button" onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="text-xs text-red-500 hover:underline">Remove</button>
          </li>
        ))}
        {items.length === 0 && <li className="py-2 text-xs text-gray-400">Nothing here yet.</li>}
      </ul>
      <div className="flex gap-2">
        <input type="text" value={draft} placeholder={section.placeholder} className={inp}
          onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" onClick={add}
          className="px-4 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 whitespace-nowrap">+ Add</button>
      </div>
    </>
  );
}

function PairListEditor({ section, items, onChange }: {
  section: PairSection;
  items: Record<string, string>[];
  onChange: (next: Record<string, string>[]) => void;
}) {
  const [name, setName]   = useState('');
  const [extra, setExtra] = useState('');
  const add = () => {
    const n = name.trim();
    if (!n) return;
    if (items.some(i => i.name.toLowerCase() === n.toLowerCase())) { alert(`"${n}" is already in the list.`); return; }
    const e = section.extraKey === 'code' ? extra.trim().toUpperCase() : extra.trim();
    onChange([...items, { name: n, [section.extraKey]: e }]);
    setName(''); setExtra('');
  };
  const setExtraAt = (i: number, v: string) =>
    onChange(items.map((it, idx) => idx === i ? { ...it, [section.extraKey]: section.extraKey === 'code' ? v.toUpperCase() : v } : it));

  return (
    <>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-xs font-semibold text-gray-500 mb-1">
        <span>{section.nameLabel}</span><span>{section.extraLabel}</span><span />
      </div>
      <div className="space-y-2 mb-3">
        {items.map((it, i) => (
          <div key={it.name + i} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
            <div className="text-sm text-gray-800 px-1">{it.name}</div>
            <input type="text" value={it[section.extraKey] ?? ''} onChange={e => setExtraAt(i, e.target.value)}
              maxLength={section.extraKey === 'code' ? 4 : undefined} className={inp} />
            <button type="button" onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="text-xs text-red-500 hover:underline">Remove</button>
          </div>
        ))}
        {items.length === 0 && <p className="text-xs text-gray-400">Nothing here yet.</p>}
      </div>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <input type="text" value={name} placeholder="Name" className={inp} onChange={e => setName(e.target.value)} />
        <input type="text" value={extra} placeholder={section.extraPlaceholder} className={inp}
          maxLength={section.extraKey === 'code' ? 4 : undefined}
          onChange={e => setExtra(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
        <button type="button" onClick={add}
          className="px-4 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 whitespace-nowrap">+ Add</button>
      </div>
    </>
  );
}

/** Price of one sqft for every Solid / Grill x thickness combination. */
function RatesEditor({ thicknesses, rates, onChange }: {
  thicknesses: string[]; rates: Record<string, number>; onChange: (next: Record<string, number>) => void;
}) {
  const setRate = (key: string, v: string) => {
    const next = { ...rates };
    const n = parseFloat(v);
    if (n > 0) next[key] = n; else delete next[key];
    onChange(next);
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-gray-500 text-left">
            <th className="py-1.5 pr-3 font-semibold">Thickness</th>
            {RATE_TYPES.map(p => <th key={p} className="py-1.5 px-1 font-semibold">{p} (&#8377;)</th>)}
          </tr>
        </thead>
        <tbody>
          {thicknesses.map(t => (
            <tr key={t} className="border-t border-gray-100">
              <td className="py-1.5 pr-3 text-gray-800">{t}</td>
              {RATE_TYPES.map(p => {
                const key = rateKey(p, t);
                return (
                  <td key={key} className="py-1.5 px-1">
                    <input type="number" min="0" value={rates[key] ?? ''} placeholder="0" className={inp}
                      onChange={e => setRate(key, e.target.value)} />
                  </td>
                );
              })}
            </tr>
          ))}
          {thicknesses.length === 0 && <tr><td colSpan={3} className="py-2 text-xs text-gray-400">Add thicknesses above first.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default function AdminPage() {
  return <AdminPasswordGate>{lock => <AdminDashboard onLock={lock} />}</AdminPasswordGate>;
}

function AdminDashboard({ onLock }: { onLock: () => void }) {
  const { firebaseUser } = useAuth();
  const [options, setOptions] = useState<DropdownOptions>(DEFAULT_OPTIONS);
  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [dirty,   setDirty]   = useState(false);
  const [toast,   setToast]   = useState('');

  useEffect(() => { loadDropdownOptions().then(o => { setOptions(o); setLoading(false); }); }, []);

  function update<K extends keyof DropdownOptions>(key: K, next: DropdownOptions[K]) {
    setOptions(o => ({ ...o, [key]: next }));
    setDirty(true);
    setToast('');
  }

  async function save() {
    // Sales executives need a code for the quotation number
    const missing = options.salesExecutives.find(s => !s.code.trim());
    if (missing) { alert(`Give "${missing.name}" a 2-letter code.`); return; }
    setSaving(true);
    try {
      await saveDropdownOptions(options, firebaseUser!.uid);
      setDirty(false);
      setToast('Saved. The quotation forms now use these lists.');
    } catch (e) {
      alert('Save failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-gray-500">Loading...</p>;

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-xl font-bold text-gray-800">Admin Dashboard</h2>
        <div className="flex items-center gap-2">
          <button onClick={onLock}
            className="px-4 py-2 rounded-lg text-sm font-medium text-gray-500 border border-gray-200 hover:bg-gray-50">Lock</button>
          <button onClick={save} disabled={saving || !dirty}
            className="px-5 py-2 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 disabled:opacity-40">
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      </div>
      <p className="text-xs text-gray-500 mb-5">
        Manage the dropdown lists used on Create / Edit Quotation. Changes apply after you press Save.
        {toast && <span className="ml-2 text-emerald-600 font-medium">{toast}</span>}
      </p>

      <div className="space-y-5">
        {SECTIONS.map(section => (
          <div key={section.key} className="bg-white border border-[#ede5d4] rounded-xl p-5">
            <h3 className="font-semibold text-gray-700 text-sm mb-1">{section.title}</h3>
            <p className="text-xs text-gray-400 mb-4 pb-3 border-b border-gray-100">{section.hint}</p>
            {section.kind === 'list'
              ? <StringListEditor section={section} items={options[section.key]}
                  onChange={next => update(section.key, next)} />
              : <PairListEditor section={section}
                  items={options[section.key] as unknown as Record<string, string>[]}
                  onChange={next => update(section.key, next as never)} />}
          </div>
        ))}

        <div className="bg-white border border-[#ede5d4] rounded-xl p-5">
          <h3 className="font-semibold text-gray-700 text-sm mb-1">Rates per sqft</h3>
          <p className="text-xs text-gray-400 mb-4 pb-3 border-b border-gray-100">
            Brass Metal Casting price of one sq ft for &quot;Solid per sqft&quot; and &quot;Grill per sqft&quot; at each thickness. White Metal Casting is automatically 40% less. Leave a box empty to enter that price by hand on the quotation.
            Unit price = rate &times; area in sq ft. Size is typed in inches: Square/Rectangle = (W&times;L)&divide;144, Half Round = &pi;&times;d&sup2;&divide;8&divide;144, Full Round = &pi;&times;d&sup2;&divide;4&divide;144 (&pi; = 3.14, d = diameter typed in the Width box).
          </p>
          <RatesEditor thicknesses={options.thicknesses} rates={options.rates}
            onChange={next => update('rates', next)} />
        </div>
      </div>
    </div>
  );
}
