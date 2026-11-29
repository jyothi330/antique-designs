import {
  collection, doc, setDoc, updateDoc, deleteDoc,
  getDocs, serverTimestamp, type Timestamp,
} from 'firebase/firestore';
import { initializeApp, deleteApp, getApps } from 'firebase/app';
import {
  getAuth, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut,
} from 'firebase/auth';
import { db, auth, firebaseConfig } from './firebase';
import { logActivity } from './audit';
import type { PermissionMap, UserProfile, UserRole } from '../types';

const COL = 'users';

/** Fetch all user profiles from Firestore (owner only — enforced by rules) */
export async function listUsers(): Promise<UserProfile[]> {
  const snap = await getDocs(collection(db, COL));
  return snap.docs.map(d => ({ ...(d.data() as UserProfile), uid: d.id }));
}

function randomPassword(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(36).padStart(2, '0')).join('').slice(0, 24) + 'Aa1!';
}

/**
 * Create a real login for a new employee.
 *
 * The Auth account is created on a throw-away secondary Firebase app so the
 * owner's own session is not replaced. The employee gets a password-reset
 * email and sets their own password — the owner never sees it.
 * The Firestore profile (role, permissions, active) is then written by the owner.
 */
export async function createUser(data: {
  name: string;
  email: string;
  role: UserRole;
  permissions: PermissionMap;
}, createdBy: string): Promise<{ uid: string; emailSent: boolean }> {
  const email = data.email.trim().toLowerCase();
  const name  = data.name.trim();

  const secondary = initializeApp(firebaseConfig, `secondary-${Date.now()}`);
  let uid: string;
  try {
    const secAuth = getAuth(secondary);
    const cred = await createUserWithEmailAndPassword(secAuth, email, randomPassword());
    uid = cred.user.uid;
    await signOut(secAuth);
  } finally {
    await deleteApp(secondary).catch(() => undefined);
  }

  await setDoc(doc(db, COL, uid), {
    uid,
    name,
    email,
    role:        data.role,
    active:      true,
    permissions: data.role === 'owner' ? {} : data.permissions,
    createdBy,
    createdAt:   serverTimestamp(),
    updatedAt:   serverTimestamp(),
    disabledAt:  null,
  });

  let emailSent = true;
  try {
    await sendPasswordResetEmail(auth, email);
  } catch {
    emailSent = false;
  }

  await logActivity('user.created', `${name} (${email}) as ${data.role}`);
  return { uid, emailSent };
}

/** Edit name / role / permissions. Logs a separate event when permissions or role change. */
export async function updateUser(
  before: UserProfile,
  data: { name: string; role: UserRole; permissions: PermissionMap },
): Promise<void> {
  const permissions = data.role === 'owner' ? {} : data.permissions;
  await updateDoc(doc(db, COL, before.uid), {
    name:        data.name.trim(),
    role:        data.role,
    permissions,
    updatedAt:   serverTimestamp(),
  });

  const accessChanged =
    before.role !== data.role ||
    JSON.stringify(before.permissions ?? {}) !== JSON.stringify(permissions);

  if (accessChanged) {
    await logActivity('user.permissions_changed', `${before.name} (${before.email}) -> ${data.role}`);
  }
  if (before.name !== data.name.trim()) {
    await logActivity('user.updated', `${before.name} renamed to ${data.name.trim()}`);
  }
}

/** Enable access. */
export async function activateUser(u: UserProfile): Promise<void> {
  await updateDoc(doc(db, COL, u.uid), {
    active: true, disabledAt: null, updatedAt: serverTimestamp(),
  });
  await logActivity('user.activated', `${u.name} (${u.email})`);
}

/**
 * Disable access. Firestore rules check `active` on every read/write, so this
 * blocks all data access immediately, and the user's open session is signed
 * out live by AuthContext. Their quotations are left untouched.
 */
export async function deactivateUser(u: UserProfile): Promise<void> {
  await updateDoc(doc(db, COL, u.uid), {
    active: false, disabledAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  await logActivity('user.disabled', `${u.name} (${u.email})`);
}

/** Permanently remove a user's profile. Their quotations are kept. */
export async function removeUser(u: UserProfile): Promise<void> {
  await deleteDoc(doc(db, COL, u.uid));
  await logActivity('user.deleted', `${u.name} (${u.email})`);
}

/** Email a password-reset link to the user. */
export async function sendReset(u: UserProfile): Promise<void> {
  await sendPasswordResetEmail(auth, u.email);
  await logActivity('user.password_reset', `${u.name} (${u.email})`);
}

/** Stamp the profile with the time of this login. Allowed for the user on their own doc by the rules. */
export async function touchLastLogin(uid: string): Promise<void> {
  await updateDoc(doc(db, COL, uid), { lastLoginAt: serverTimestamp() });
}

export function tsToDate(t?: Timestamp | null): Date | null {
  return t && typeof t.toDate === 'function' ? t.toDate() : null;
}

// Defensive: make sure no stale secondary apps linger after hot reloads
export function cleanupSecondaryApps() {
  getApps().filter(a => a.name.startsWith('secondary-')).forEach(a => { void deleteApp(a); });
}
