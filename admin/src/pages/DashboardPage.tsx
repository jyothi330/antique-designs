import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, getCountFromServer, query, where, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import type { Quotation } from '../types';

// ── live stats hook ───────────────────────────────────────────────────────────
function useDashboardStats(enabled: boolean, uid: string | undefined, isOwner: boolean) {
  const [stats, setStats] = useState({
    quotations:   0,
    customers:    0,
    revenue:      0,
    loading:      enabled,
  });

  useEffect(() => {
    if (!enabled || !uid) return;
    async function load() {
      // Owner sees totals for all quotations; everyone else only their own
      const mine = isOwner ? [] : [where('createdBy', '==', uid!)];
      // Independent requests: one failing must not blank out the others
      const [qRes, cRes, revRes] = await Promise.allSettled([
        getCountFromServer(query(collection(db, 'quotations'), ...mine)),
        getCountFromServer(collection(db, 'customers')),
        getDocs(query(collection(db, 'quotations'), ...mine)),
      ]);
      [qRes, cRes, revRes].forEach(r => { if (r.status === 'rejected') console.warn('Dashboard stat failed', r.reason); });

      const revenue = revRes.status === 'fulfilled'
        ? revRes.value.docs.reduce((sum, d) => {
            const data = d.data() as Quotation;
            return data.status === 'rejected' ? sum : sum + (Number(data.grandTotal) || 0);
          }, 0)
        : 0;

      setStats({
        quotations: qRes.status === 'fulfilled' ? qRes.value.data().count : 0,
        customers:  cRes.status === 'fulfilled' ? cRes.value.data().count : 0,
        revenue,
        loading:    false,
      });
    }
    void load();
  }, [enabled, uid, isOwner]);

  return stats;
}

// ── recent quotations hook ────────────────────────────────────────────────────
function useRecentQuotations(enabled: boolean, uid: string | undefined, isOwner: boolean) {
  const [rows, setRows] = useState<Quotation[]>([]);
  useEffect(() => {
    if (!enabled || !uid) return;
    const q = isOwner
      ? query(collection(db, 'quotations'), orderBy('createdAt', 'desc'), limit(5))
      : query(collection(db, 'quotations'), where('createdBy', '==', uid));
    getDocs(q)
      .then(snap => {
        const list = snap.docs.map(d => ({ ...(d.data() as Quotation), id: d.id }));
        if (!isOwner) list.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setRows(list.slice(0, 5));
      })
      .catch(() => undefined);
  }, [enabled, uid, isOwner]);
  return rows;
}

// ── helpers ───────────────────────────────────────────────────────────────────
/** Full amount in Indian format, e.g. ₹12,34,567 */
function fmtRevenue(n: number): string {
  return '₹' + Math.round(n).toLocaleString('en-IN');
}

function fmtINR(n: number): string {
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

const STATUS_CLASSES: Record<string, string> = {
  approved:          'bg-green-100 text-green-800',
  pending:           'bg-amber-100 text-amber-800',
  draft:             'bg-gray-100 text-gray-700',
  rejected:          'bg-red-100 text-red-800',
  'In Production':   'bg-blue-100 text-blue-800',
  'Ready to Ship':   'bg-blue-100 text-blue-800',
  'Materials Ordered':'bg-amber-100 text-amber-800',
};

function Badge({ status }: { status: string }) {
  return (
    <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${STATUS_CLASSES[status] ?? 'bg-gray-100 text-gray-700'}`}>
      {status}
    </span>
  );
}

// ── component ─────────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const { profile, can, isOwner } = useAuth();
  const navigate    = useNavigate();
  const showReports = can('reports.view');
  const showQuotes  = can('quotations.view');
  const stats       = useDashboardStats(showReports, profile?.uid, isOwner);
  const recent      = useRecentQuotations(showQuotes, profile?.uid, isOwner);

  const statCards = showReports ? [
    { label: 'Total Quotations', value: stats.loading ? '\u2026' : String(stats.quotations), icon: '&#128203;', color: 'text-amber-700', path: '/quotations' },
    { label: 'Total Customers',  value: stats.loading ? '\u2026' : String(stats.customers),  icon: '&#128101;', color: 'text-blue-700',   path: '/customers'  },
    { label: 'Revenue (&#8377;)',value: stats.loading ? '\u2026' : fmtRevenue(stats.revenue), icon: '&#128176;', color: 'text-green-700',  path: '/quotations' },
  ] : [];
  const quickActions = [
    { label: 'New Quotation', path: '/quotations/new', color: 'bg-amber-600',   emoji: '📋', ok: can('quotations.create') },
    { label: 'Add Customer',  path: '/customers',      color: 'bg-blue-600',    emoji: '👤', ok: can('customers.manage') },
    { label: 'Quotations',    path: '/quotations',     color: 'bg-purple-600',  emoji: '📄', ok: can('quotations.view') },
  ].filter(a => a.ok);

  return (
    <div>
      {/* Greeting */}
      <h2 className="text-xl font-bold text-gray-800 mb-1">
        Good day, {profile?.name?.split(' ')[0] ?? 'there'} 👋
      </h2>
      <p className="text-sm text-gray-500 mb-5 capitalize">
        Role: <strong>{profile?.role}</strong>
      </p>

      {/* Stats */}
      {statCards.length > 0 && <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {statCards.map(s => (
          <div key={s.label} onClick={() => navigate(s.path)}
            className="bg-white border border-[#ede5d4] rounded-xl p-4 hover:shadow-md transition-shadow cursor-pointer">
            <div className="flex items-start justify-between mb-3">
              <span className="text-2xl" dangerouslySetInnerHTML={{ __html: s.icon }} />
              <span className="text-xs text-gray-400 font-medium">Live</span>
            </div>
            <div className={`text-2xl font-bold ${s.color}`}>{s.value}</div>
            <div className="text-xs text-gray-500 mt-0.5" dangerouslySetInnerHTML={{ __html: s.label }} />
          </div>
        ))}
      </div>}

      {/* Two-column */}
      <div className="grid lg:grid-cols-5 gap-5">

        {/* Recent Quotations */}
        {showQuotes && <div className="lg:col-span-3 bg-white border border-[#ede5d4] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <h3 className="font-semibold text-gray-800 text-sm">Recent Quotations</h3>
            <button onClick={() => navigate('/quotations')} className="text-xs text-amber-700 hover:underline font-medium">
              View all →
            </button>
          </div>
          <div className="overflow-x-auto">
            {recent.length === 0 ? (
              <div className="px-5 py-10 text-center text-gray-400 text-sm">
                No quotations yet. <button onClick={() => navigate('/quotations/new')} className="text-amber-700 hover:underline">Create one →</button>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wide">
                    <th className="px-5 py-3 text-left font-semibold">No.</th>
                    <th className="px-5 py-3 text-left font-semibold">Customer</th>
                    <th className="px-5 py-3 text-right font-semibold hidden sm:table-cell">Amount</th>
                    <th className="px-5 py-3 text-left font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((q, idx) => (
                    <tr key={q.id} className={'border-b border-[#f0ece4] hover:bg-[#fdf8ee] cursor-pointer' + (idx === recent.length - 1 ? ' border-b-0' : '')}
                      onClick={() => navigate('/quotations')}>
                      <td className="px-5 py-3 font-mono text-xs text-amber-700 font-semibold">{q.quotationNo}</td>
                      <td className="px-5 py-3 font-medium text-gray-800">
                        {q.customerName}
                        <div className="text-xs text-gray-400">{q.customerPlace}</div>
                      </td>
                      <td className="px-5 py-3 text-gray-700 hidden sm:table-cell text-right">{fmtINR(q.grandTotal)}</td>
                      <td className="px-5 py-3"><Badge status={q.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>}

        {/* Quick actions */}
        <div className="lg:col-span-2 bg-white border border-[#ede5d4] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <h3 className="font-semibold text-gray-800 text-sm">Quick Actions</h3>
          </div>
          <div className="p-4 grid grid-cols-2 gap-3">
            {quickActions.map(a => (
              <button key={a.label} onClick={() => navigate(a.path)}
                className={`${a.color} text-white rounded-xl p-4 text-left hover:opacity-90 transition-opacity`}>
                <div className="text-xl mb-2">{a.emoji}</div>
                <div className="text-xs font-semibold">{a.label}</div>
              </button>
            ))}
          </div>

          {/* Revenue breakdown */}
          {showReports && <div className="px-5 pb-5">
            <div className="bg-amber-50 border border-amber-100 rounded-xl p-4">
              <div className="text-xs font-semibold text-amber-700 uppercase tracking-wide mb-3">Revenue Summary</div>
              <div className="text-2xl font-bold text-amber-800">
                {stats.loading ? '…' : fmtRevenue(stats.revenue)}
              </div>
              <div className="text-xs text-amber-600 mt-1">Across {stats.quotations} quotation{stats.quotations !== 1 ? 's' : ''}</div>
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}
