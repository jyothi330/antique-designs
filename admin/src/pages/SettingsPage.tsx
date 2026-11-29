import { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import AdminPasswordGate from '../components/AdminPasswordGate';
import { getSettings, saveSettings } from '../lib/settings';

// ── defaults (used on first launch before any Firestore doc exists) ────────────
const DEFAULTS = {
  companyName:           'ANTIQUE DESIGNS',
  gstNumber:             '29ABTFA2399G1ZT',
  address:               '#39/1 CHANNENAHALLI, KADABAGERE POST, MAGADI MAIN ROAD, BANGALORE SOUTH - 562130',
  email:                 'hello@antique-designs.com',
  website:               'www.antiquedesigns.in',
  phones:                '',   // comma-separated string in UI → array on save
  bankName:              'UNION BANK OF INDIA',
  bankAccount:           '317225140000004',
  bankIfsc:              'UBIN0931721',
  bankBranch:            'CHANNENAHALLI',
  defaultHsnCode:        '74199930',
  defaultGstPercent:     '5',
  defaultValidityDays:   '30',
  defaultPackingCharge:  '1000',
  advancePercent:        '75',
  deliveryLeadDays:      '45',
};

type FormState = typeof DEFAULTS;

export default function SettingsPage() {
  return (
    <AdminPasswordGate title="Settings">
      {lock => <SettingsContent onLock={lock} />}
    </AdminPasswordGate>
  );
}

function SettingsContent({ onLock }: { onLock: () => void }) {
  const { firebaseUser, can } = useAuth();
  // Editing requires the settings permission (also enforced by Firestore rules).
  const isOwner = can('settings.manage');

  const [form,    setForm]    = useState<FormState>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [toast,   setToast]   = useState('');
  const [dirty,   setDirty]   = useState(false);

  // ── load from Firestore on mount ─────────────────────────────────────────────
  useEffect(() => {
    getSettings().then(s => {
      if (s) {
        setForm({
          companyName:          s.companyName          ?? DEFAULTS.companyName,
          gstNumber:            s.gstNumber            ?? DEFAULTS.gstNumber,
          address:              s.address              ?? DEFAULTS.address,
          email:                s.email                ?? DEFAULTS.email,
          website:              s.website              ?? DEFAULTS.website,
          phones:               (s.phones ?? []).join(', '),
          bankName:             s.bankName             ?? DEFAULTS.bankName,
          bankAccount:          s.bankAccount          ?? DEFAULTS.bankAccount,
          bankIfsc:             s.bankIfsc             ?? DEFAULTS.bankIfsc,
          bankBranch:           s.bankBranch           ?? DEFAULTS.bankBranch,
          defaultHsnCode:       s.defaultHsnCode       ?? DEFAULTS.defaultHsnCode,
          defaultGstPercent:    String(s.defaultGstPercent    ?? DEFAULTS.defaultGstPercent),
          defaultValidityDays:  String(s.defaultValidityDays  ?? DEFAULTS.defaultValidityDays),
          defaultPackingCharge: String(s.defaultPackingCharge ?? DEFAULTS.defaultPackingCharge),
          advancePercent:       String(s.advancePercent       ?? DEFAULTS.advancePercent),
          deliveryLeadDays:     String(s.deliveryLeadDays     ?? DEFAULTS.deliveryLeadDays),
        });
      }
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  function set(key: keyof FormState, value: string) {
    setForm(p => ({ ...p, [key]: value }));
    setDirty(true);
  }

  async function handleSave() {
    setSaving(true);
    try {
      await saveSettings({
        companyName:          form.companyName.trim(),
        gstNumber:            form.gstNumber.trim(),
        address:              form.address.trim(),
        email:                form.email.trim(),
        website:              form.website.trim(),
        phones:               form.phones.split(',').map(p => p.trim()).filter(Boolean),
        bankName:             form.bankName.trim(),
        bankAccount:          form.bankAccount.trim(),
        bankIfsc:             form.bankIfsc.trim(),
        bankBranch:           form.bankBranch.trim(),
        defaultHsnCode:       form.defaultHsnCode.trim(),
        defaultGstPercent:    parseFloat(form.defaultGstPercent)    || 5,
        defaultValidityDays:  parseInt(form.defaultValidityDays)    || 30,
        defaultPackingCharge: parseFloat(form.defaultPackingCharge) || 1000,
        advancePercent:       parseFloat(form.advancePercent)       || 75,
        deliveryLeadDays:     parseInt(form.deliveryLeadDays)       || 45,
        updatedBy:            firebaseUser?.uid ?? '',
      }, firebaseUser?.uid ?? '');
      setDirty(false);
      setToast('Settings saved successfully!');
      setTimeout(() => setToast(''), 3000);
    } catch (e) {
      alert('Save failed: ' + (e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    // Re-load from Firestore (discard unsaved changes)
    setLoading(true);
    getSettings().then(s => {
      if (s) {
        setForm({
          companyName:          s.companyName          ?? DEFAULTS.companyName,
          gstNumber:            s.gstNumber            ?? DEFAULTS.gstNumber,
          address:              s.address              ?? DEFAULTS.address,
          email:                s.email                ?? DEFAULTS.email,
          website:              s.website              ?? DEFAULTS.website,
          phones:               (s.phones ?? []).join(', '),
          bankName:             s.bankName             ?? DEFAULTS.bankName,
          bankAccount:          s.bankAccount          ?? DEFAULTS.bankAccount,
          bankIfsc:             s.bankIfsc             ?? DEFAULTS.bankIfsc,
          bankBranch:           s.bankBranch           ?? DEFAULTS.bankBranch,
          defaultHsnCode:       s.defaultHsnCode       ?? DEFAULTS.defaultHsnCode,
          defaultGstPercent:    String(s.defaultGstPercent    ?? DEFAULTS.defaultGstPercent),
          defaultValidityDays:  String(s.defaultValidityDays  ?? DEFAULTS.defaultValidityDays),
          defaultPackingCharge: String(s.defaultPackingCharge ?? DEFAULTS.defaultPackingCharge),
          advancePercent:       String(s.advancePercent       ?? DEFAULTS.advancePercent),
          deliveryLeadDays:     String(s.deliveryLeadDays     ?? DEFAULTS.deliveryLeadDays),
        });
      } else {
        setForm(DEFAULTS);
      }
      setDirty(false);
    }).finally(() => setLoading(false));
  }

  const inp = (disabled: boolean) =>
    'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500' +
    (disabled ? ' opacity-60 cursor-not-allowed' : '');
  const lbl = 'block text-xs font-semibold text-gray-500 mb-1.5';

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto">
        <h2 className="text-xl font-bold text-gray-800 mb-5">Settings</h2>
        <div className="text-center py-20 text-gray-400 text-sm">Loading settings&hellip;</div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto pb-8">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Settings</h2>
          {dirty && <p className="text-xs text-amber-600 mt-0.5 font-medium">You have unsaved changes</p>}
        </div>
        {isOwner && (
          <div className="flex items-center gap-2">
            <button onClick={onLock}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-200 text-gray-500 hover:bg-gray-50 transition-colors">
              Lock
            </button>
            <button onClick={handleReset} disabled={saving || !dirty}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-40 transition-colors">
              Discard
            </button>
            <button onClick={handleSave} disabled={saving || !dirty}
              className="px-5 py-2 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 disabled:opacity-50 transition-opacity">
              {saving ? 'Saving\u2026' : 'Save Settings'}
            </button>
          </div>
        )}
      </div>

      {!isOwner && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-700 font-medium mb-5">
          &#9888;&#65039; You have read-only access. Only the <strong>owner</strong> can modify these values.
        </div>
      )}

      {/* Success toast */}
      {toast && (
        <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm text-green-700 font-medium mb-5 flex items-center justify-between">
          <span>&#10003; {toast}</span>
          <button onClick={() => setToast('')} className="text-green-500 hover:text-green-700 text-lg leading-none">&times;</button>
        </div>
      )}

      {/* Company Info */}
      <div className="bg-white border border-[#ede5d4] rounded-xl p-6 mb-5">
        <h3 className="font-semibold text-gray-800 text-sm mb-4 pb-3 border-b border-gray-100">Company Information</h3>
        <div className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={lbl}>Company Name</label>
              <input type="text" value={form.companyName} disabled={!isOwner}
                onChange={e => set('companyName', e.target.value)} className={inp(!isOwner)} />
            </div>
            <div>
              <label className={lbl}>GST Number</label>
              <input type="text" value={form.gstNumber} disabled={!isOwner}
                onChange={e => set('gstNumber', e.target.value)} className={inp(!isOwner)} />
            </div>
          </div>
          <div>
            <label className={lbl}>Address</label>
            <textarea rows={2} value={form.address} disabled={!isOwner}
              onChange={e => set('address', e.target.value)}
              className={'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 resize-none focus:outline-none focus:border-amber-500' +
                (!isOwner ? ' opacity-60 cursor-not-allowed' : '')} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className={lbl}>Email</label>
              <input type="email" value={form.email} disabled={!isOwner}
                onChange={e => set('email', e.target.value)} className={inp(!isOwner)} />
            </div>
            <div>
              <label className={lbl}>Website</label>
              <input type="text" value={form.website} disabled={!isOwner}
                onChange={e => set('website', e.target.value)} className={inp(!isOwner)} />
            </div>
          </div>
          <div>
            <label className={lbl}>Phone Numbers <span className="text-gray-400 font-normal">(comma-separated)</span></label>
            <input type="text" value={form.phones} disabled={!isOwner}
              onChange={e => set('phones', e.target.value)}
              placeholder="e.g. +91 98765 43210, +91 80 1234 5678"
              className={inp(!isOwner)} />
          </div>
        </div>
      </div>

      {/* Bank Details */}
      <div className="bg-white border border-[#ede5d4] rounded-xl p-6 mb-5">
        <h3 className="font-semibold text-gray-800 text-sm mb-4 pb-3 border-b border-gray-100">Bank Details</h3>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className={lbl}>Bank Name</label>
            <input type="text" value={form.bankName} disabled={!isOwner}
              onChange={e => set('bankName', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>Account Number</label>
            <input type="text" value={form.bankAccount} disabled={!isOwner}
              onChange={e => set('bankAccount', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>IFSC Code</label>
            <input type="text" value={form.bankIfsc} disabled={!isOwner}
              onChange={e => set('bankIfsc', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>Branch</label>
            <input type="text" value={form.bankBranch} disabled={!isOwner}
              onChange={e => set('bankBranch', e.target.value)} className={inp(!isOwner)} />
          </div>
        </div>
      </div>

      {/* Quotation Defaults */}
      <div className="bg-white border border-[#ede5d4] rounded-xl p-6 mb-5">
        <h3 className="font-semibold text-gray-800 text-sm mb-4 pb-3 border-b border-gray-100">Quotation Defaults</h3>
        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className={lbl}>HSN Code</label>
            <input type="text" value={form.defaultHsnCode} disabled={!isOwner}
              onChange={e => set('defaultHsnCode', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>Default GST (%)</label>
            <input type="number" value={form.defaultGstPercent} disabled={!isOwner}
              onChange={e => set('defaultGstPercent', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>Validity (days)</label>
            <input type="number" value={form.defaultValidityDays} disabled={!isOwner}
              onChange={e => set('defaultValidityDays', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>Packing Charge (&#8377;)</label>
            <input type="number" value={form.defaultPackingCharge} disabled={!isOwner}
              onChange={e => set('defaultPackingCharge', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>Advance Required (%)</label>
            <input type="number" value={form.advancePercent} disabled={!isOwner}
              onChange={e => set('advancePercent', e.target.value)} className={inp(!isOwner)} />
          </div>
          <div>
            <label className={lbl}>Delivery Lead Days</label>
            <input type="number" value={form.deliveryLeadDays} disabled={!isOwner}
              onChange={e => set('deliveryLeadDays', e.target.value)} className={inp(!isOwner)} />
          </div>
        </div>
      </div>

      {/* Bottom save bar */}
      {isOwner && (
        <div className={`sticky bottom-4 flex justify-end gap-3 transition-opacity ${dirty ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
          <div className="bg-white border border-[#ede5d4] rounded-xl shadow-lg px-4 py-3 flex items-center gap-3">
            <span className="text-xs text-amber-700 font-medium">Unsaved changes</span>
            <button onClick={handleReset} disabled={saving}
              className="px-4 py-1.5 rounded-lg text-sm font-medium border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors disabled:opacity-50">
              Discard
            </button>
            <button onClick={handleSave} disabled={saving}
              className="px-5 py-1.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 disabled:opacity-50 transition-opacity">
              {saving ? 'Saving\u2026' : 'Save Settings'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
