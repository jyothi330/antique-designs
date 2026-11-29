import {
  addDoc, collection, getDocs, limit, orderBy, query, serverTimestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import type { AuditAction, AuditLog } from '../types';

const COL = 'auditLogs';

/** The signed-in user — kept up to date by AuthContext so any module can log without prop-drilling. */
let actor: { uid: string; name: string; email: string } | null = null;

export function setAuditActor(a: { uid: string; name: string; email: string } | null) {
  actor = a;
}

/**
 * Record a user activity. Never throws — a failed audit write must not break the action itself.
 * `actorOverride` is for events that happen before the actor is registered (e.g. login).
 */
export async function logActivity(
  action: AuditAction,
  details = '',
  actorOverride?: { uid: string; name: string; email: string },
): Promise<void> {
  const a = actorOverride ?? actor;
  if (!a || !db) return;
  try {
    await addDoc(collection(db, COL), {
      uid:       a.uid,
      userName:  a.name,
      userEmail: a.email,
      action,
      details,
      createdAt: serverTimestamp(),
    });
  } catch (e) {
    console.warn('Audit log write failed', e);
  }
}

/** Latest audit entries (owner only — enforced by Firestore rules). */
export async function listAuditLogs(max = 200): Promise<AuditLog[]> {
  const snap = await getDocs(query(collection(db, COL), orderBy('createdAt', 'desc'), limit(max)));
  return snap.docs.map(d => ({ ...(d.data() as Omit<AuditLog, 'id'>), id: d.id }));
}

export const ACTION_LABELS: Record<AuditAction, string> = {
  'login':                    'Logged in',
  'quotation.created':        'Quotation created',
  'quotation.edited':         'Quotation edited',
  'quotation.downloaded':     'Quotation downloaded',
  'user.created':             'User created',
  'user.activated':           'User activated',
  'user.disabled':            'User disabled',
  'user.updated':             'User updated',
  'user.permissions_changed': 'Permissions changed',
  'user.deleted':             'User deleted',
  'user.password_reset':      'Password reset sent',
};
