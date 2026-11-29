import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import {
  listUsers, createUser, updateUser, activateUser, deactivateUser,
  removeUser, sendReset, tsToDate,
} from '../lib/users';
import { listAuditLogs, ACTION_LABELS } from '../lib/audit';
import {
  PERMISSIONS, ROLE_LABELS, ROLE_DEFAULTS, resolvePermissions, diffFromRole,
} from '../lib/permissions';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Toast, { type ToastType } from '../components/ui/Toast';
import type { AuditLog, PermissionKey, UserProfile, UserRole } from '../types';

const inp = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500';
const lbl = 'block text-xs font-semibold text-gray-500 mb-1.5';
const btnGhost = 'text-xs border rounded px-2 py-1 transition-colors disabled:opacity-40';

function fmt(d: Date | null): string {
  if (!d) return '\u2014';
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

type Pending =
  | { kind: 'disable' | 'enable' | 'delete' | 'reset'; user: UserProfile }
  | null;

export default function UsersPage() {
  const { profile } = useAuth();
  const [tab,     setTab]     = useState<'users' | 'audit'>('users');
  const [users,   setUsers]   = useState<UserProfile[]>([]);
  const [logs,    setLogs]    = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState('');
  const [editing, setEditing] = useState<UserProfile | 'new' | null>(null);
  const [pending, setPending] = useState<Pending>(null);
  const [busyId,  setBusyId]  = useState<string | null>(null);
  const [toast,   setToast]   = useState<{ msg: string; type: ToastType } | null>(null);
  const [search,  setSearch]  = useState('');

  const loadUsers = useCallback(() => listUsers().then(list => {
    list.sort((a, b) => (a.role === 'owner' ? 0 : 1) - (b.role === 'owner' ? 0 : 1) || a.name.localeCompare(b.name));
    setUsers(list);
    setError('');
  }).catch(e => {
    setError('Could not load users: ' + (e instanceof Error ? e.message : String(e)));
  }).finally(() => setLoading(false)), []);

  const loadLogs = useCallback(() => listAuditLogs(300).then(l => {
    setLogs(l);
    setError('');
  }).catch(e => {
    setError('Could not load activity log: ' + (e instanceof Error ? e.message : String(e)));
  }).finally(() => setLoading(false)), []);

  useEffect(() => {
    void (tab === 'users' ? loadUsers() : loadLogs());
  }, [tab, loadUsers, loadLogs]);

  const activeOwners = users.filter(u => u.role === 'owner' && u.active).length;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(u => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [users, search]);

  const show = (msg: string, type: ToastType = 'success') => setToast({ msg, type });

  async function runPending() {
    if (!pending) return;
    const { kind, user } = pending;
    setPending(null);
    setBusyId(user.uid);
    try {
      if (kind === 'disable')      { await deactivateUser(user); show(`${user.name} disabled. Access is blocked.`); }
      else if (kind === 'enable')  { await activateUser(user);   show(`${user.name} enabled.`); }
      else if (kind === 'delete')  { await removeUser(user);     show(`${user.name} deleted.`); }
      else                         { await sendReset(user);      show(`Password reset link sent to ${user.email}`); }
      if (kind !== 'reset') await loadUsers();
    } catch (e) {
      show('Failed: ' + (e instanceof Error ? e.message : String(e)), 'error');
    } finally {
      setBusyId(null);
    }
  }

  const confirmText: Record<NonNullable<Pending>['kind'], { title: string; label: string; danger: boolean; msg: (u: UserProfile) => string }> = {
    disable: {
      title: 'Disable access?', label: 'Disable', danger: true,
      msg: u => `${u.name} will be signed out and blocked from all data immediately. Their quotations are kept. You can enable access again at any time.`,
    },
    enable: {
      title: 'Enable access?', label: 'Enable', danger: false,
      msg: u => `${u.name} will be able to sign in again with their existing password.`,
    },
    delete: {
      title: 'Delete user?', label: 'Delete', danger: true,
      msg: u => `This removes ${u.name} (${u.email}) from the app permanently. Their quotations are kept. To reuse this email later, also delete the login in Firebase Console > Authentication.`,
    },
    reset: {
      title: 'Send password reset?', label: 'Send link', danger: false,
      msg: u => `A password reset link will be emailed to ${u.email}.`,
    },
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl font-bold text-gray-800">User Management</h1>
          <p className="text-sm text-gray-500">Give each employee their own login. Disable access the moment someone leaves.</p>
        </div>
        {tab === 'users' && (
          <button
            onClick={() => setEditing('new')}
            className="px-4 py-2 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90"
          >
            + Add User
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-[#ede5d4]">
        {([['users', 'Users'], ['audit', 'Activity Log']] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => { if (k !== tab) { setLoading(true); setError(''); setTab(k); } }}
            className={`px-4 py-2 text-sm font-semibold -mb-px border-b-2 transition-colors ${
              tab === k ? 'border-amber-600 text-amber-700' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3 mb-4">{error}</div>
      )}

      {tab === 'users' && (
        <div className="bg-white border border-[#ede5d4] rounded-xl overflow-hidden">
          <div className="p-3 border-b border-gray-100">
            <input
              type="search" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name or email" className={inp + ' max-w-xs'}
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                  <th className="px-4 py-3 font-semibold">Employee Name</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Last Login</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading&hellip;</td></tr>
                ) : filtered.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">No users found.</td></tr>
                ) : filtered.map(u => {
                  const isSelf = u.uid === profile?.uid;
                  const lastOwner = u.role === 'owner' && u.active && activeOwners <= 1;
                  const busy = busyId === u.uid;
                  return (
                    <tr key={u.uid} className="border-t border-gray-100 hover:bg-amber-50/30">
                      <td className="px-4 py-3 font-semibold text-gray-800 whitespace-nowrap">
                        {u.name}
                        {isSelf && <span className="ml-1.5 text-xs text-amber-600 font-normal">(you)</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-600">{u.email}</td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          u.role === 'owner' ? 'bg-amber-100 text-amber-800'
                          : u.role === 'manager' ? 'bg-purple-100 text-purple-800'
                          : 'bg-blue-100 text-blue-800'}`}>
                          {ROLE_LABELS[u.role] ?? u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          u.active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                          {u.active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{fmt(tsToDate(u.lastLoginAt))}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button disabled={busy} onClick={() => setEditing(u)}
                            className={`${btnGhost} border-gray-200 text-gray-600 hover:bg-gray-50`}>Edit</button>
                          {u.active ? (
                            <button disabled={busy || isSelf || lastOwner} onClick={() => setPending({ kind: 'disable', user: u })}
                              title={isSelf ? 'You cannot disable yourself' : lastOwner ? 'Cannot disable the only owner' : ''}
                              className={`${btnGhost} border-amber-200 text-amber-700 hover:bg-amber-50`}>Disable</button>
                          ) : (
                            <button disabled={busy} onClick={() => setPending({ kind: 'enable', user: u })}
                              className={`${btnGhost} border-green-200 text-green-700 hover:bg-green-50`}>Enable</button>
                          )}
                          <button disabled={busy} onClick={() => setPending({ kind: 'reset', user: u })}
                            className={`${btnGhost} border-blue-200 text-blue-700 hover:bg-blue-50`}>Reset Password</button>
                          <button disabled={busy || isSelf || lastOwner} onClick={() => setPending({ kind: 'delete', user: u })}
                            title={isSelf ? 'You cannot delete yourself' : lastOwner ? 'Cannot delete the only owner' : ''}
                            className={`${btnGhost} border-red-200 text-red-600 hover:bg-red-50`}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-[#ede5d4] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                  <th className="px-4 py-3 font-semibold">Date &amp; Time</th>
                  <th className="px-4 py-3 font-semibold">User</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                  <th className="px-4 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={4} className="px-4 py-10 text-center text-gray-400">Loading&hellip;</td></tr>
                ) : logs.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-10 text-center text-gray-400">No activity recorded yet.</td></tr>
                ) : logs.map(l => (
                  <tr key={l.id} className="border-t border-gray-100">
                    <td className="px-4 py-2.5 text-gray-500 whitespace-nowrap">{fmt(tsToDate(l.createdAt))}</td>
                    <td className="px-4 py-2.5 font-medium text-gray-800 whitespace-nowrap">{l.userName}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{ACTION_LABELS[l.action] ?? l.action}</td>
                    <td className="px-4 py-2.5 text-gray-500">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <UserModal
          user={editing === 'new' ? null : editing}
          existing={users}
          isSelf={editing !== 'new' && editing.uid === profile?.uid}
          lastOwner={editing !== 'new' && editing.role === 'owner' && editing.active && activeOwners <= 1}
          creatorUid={profile?.uid ?? ''}
          onClose={() => setEditing(null)}
          onDone={(msg, type) => { setEditing(null); show(msg, type); void loadUsers(); }}
        />
      )}

      {pending && (
        <ConfirmDialog
          title={confirmText[pending.kind].title}
          message={confirmText[pending.kind].msg(pending.user)}
          confirmLabel={confirmText[pending.kind].label}
          danger={confirmText[pending.kind].danger}
          onConfirm={() => void runPending()}
          onCancel={() => setPending(null)}
        />
      )}

      {toast && <Toast message={toast.msg} type={toast.type} onClose={() => setToast(null)} duration={5000} />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Add / Edit modal
// ─────────────────────────────────────────────────────────────────────────────

function UserModal({ user, existing, isSelf, lastOwner, creatorUid, onClose, onDone }: {
  user: UserProfile | null;
  existing: UserProfile[];
  isSelf: boolean;
  lastOwner: boolean;
  creatorUid: string;
  onClose: () => void;
  onDone: (msg: string, type?: ToastType) => void;
}) {
  const [name,  setName]  = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role,  setRole]  = useState<UserRole>(user?.role ?? 'staff');
  const [perms, setPerms] = useState(() => resolvePermissions(user?.role ?? 'staff', user?.permissions));
  const [saving, setSaving] = useState(false);
  const [err,    setErr]    = useState('');

  const roleLocked = isSelf || lastOwner;   // an owner cannot demote themselves / the last owner

  function changeRole(r: UserRole) {
    setRole(r);
    setPerms(resolvePermissions(r));   // reset to the new role's defaults
  }

  async function submit() {
    const n = name.trim();
    const em = email.trim().toLowerCase();
    if (!n) { setErr('Name is required.'); return; }
    if (!user && !/^\S+@\S+\.\S+$/.test(em)) { setErr('Enter a valid email address.'); return; }
    if (!user && existing.some(u => u.email.toLowerCase() === em)) {
      setErr('This person is already in your Users list. Use Reset Password to send them a new link, or Enable if they are disabled.');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      const permissions = diffFromRole(role, perms);
      if (user) {
        await updateUser(user, { name: n, role, permissions });
        onDone('User updated');
      } else {
        const r = await createUser({ name: n, email: em, role, permissions }, creatorUid);
        onDone(
          r.emailSent
            ? `${n} added. A link to set their password was emailed to ${em}.`
            : `${n} added, but the email could not be sent. Use Reset Password.`,
          r.emailSent ? 'success' : 'info',
        );
      }
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      setErr(
        code === 'auth/email-already-in-use'
          ? 'This email already has a login but is not in your Users list. Delete that login in Firebase Console > Authentication, then add the user again.'
          : code === 'auth/invalid-email' ? 'Enter a valid email address.'
          : 'Failed: ' + (e instanceof Error ? e.message : String(e)),
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-40" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col pointer-events-auto">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
            <h3 className="font-bold text-gray-800">{user ? 'Edit User' : 'Add User'}</h3>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">&times;</button>
          </div>

          <div className="px-6 py-5 space-y-4 overflow-y-auto">
            {err && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg px-3 py-2">{err}</div>}
            {!user && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-xs text-amber-800 leading-relaxed">
                A personal login is created for this employee and an email is sent so they can set their own password.
              </div>
            )}
            <div>
              <label className={lbl}>Employee Name *</label>
              <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Ravi Kumar" className={inp} />
            </div>
            <div>
              <label className={lbl}>Email Address *</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                disabled={!!user} placeholder="employee@example.com" className={inp + (user ? ' opacity-60' : '')} />
              {user && <p className="text-[11px] text-gray-400 mt-1">The login email cannot be changed. Delete and re-add the user to use a different email.</p>}
            </div>
            <div>
              <label className={lbl}>Role</label>
              <select value={role} onChange={e => changeRole(e.target.value as UserRole)} disabled={roleLocked} className={inp}>
                {(['owner', 'manager', 'staff'] as UserRole[]).map(r => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
              {roleLocked && <p className="text-[11px] text-gray-400 mt-1">You cannot change your own role, or the role of the only owner.</p>}
            </div>

            <div>
              <label className={lbl}>Permissions</label>
              {role === 'owner' ? (
                <p className="text-xs text-gray-500">Owner / Admin has full access to everything.</p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1.5 border border-gray-100 rounded-lg p-3 bg-gray-50">
                  {PERMISSIONS.filter(p => p.key !== 'users.manage').map(p => (
                    <label key={p.key} title={p.hint} className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={perms[p.key as PermissionKey]}
                        onChange={e => setPerms(prev => ({ ...prev, [p.key]: e.target.checked }))}
                        className="accent-amber-600"
                      />
                      {p.label}
                    </label>
                  ))}
                </div>
              )}
              {role !== 'owner' && (
                <p className="text-[11px] text-gray-400 mt-1.5">
                  Defaults for {ROLE_LABELS[role]}: {ROLE_DEFAULTS[role].map(k => PERMISSIONS.find(p => p.key === k)?.label).join(', ')}.
                </p>
              )}
            </div>
          </div>

          <div className="px-6 py-4 border-t border-gray-100 flex gap-3 justify-end bg-gray-50 rounded-b-2xl">
            <button onClick={onClose} disabled={saving}
              className="px-4 py-2 rounded-lg text-sm font-medium border border-gray-200 bg-white text-gray-600 hover:bg-gray-50">
              Cancel
            </button>
            <button onClick={() => void submit()} disabled={saving}
              className="px-5 py-2 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 disabled:opacity-50">
              {saving ? 'Saving\u2026' : user ? 'Save Changes' : 'Create & Send Email'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
