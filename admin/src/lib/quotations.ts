import {
  collection, doc, addDoc, updateDoc, getDoc, getDocs,
  query, orderBy, serverTimestamp, runTransaction, increment,
  where, limit,
} from 'firebase/firestore';
import { db } from './firebase';
import { logActivity } from './audit';
import type { Quotation } from '../types';

const COL = 'quotations';

/** Packing & Transport is charged as this percentage of the items subtotal. */
export const PACKING_PCT = 2.5;
export const packingFor = (subtotal: number) => Math.round(subtotal * PACKING_PCT) / 100;

/** Approver name -> phone number printed next to it on the quotation. */
export const APPROVER_PHONES: Record<string, string> = {
  'ABHISHEK': '9620202221',
  'DAYANAND': '8971305188',
  'HEMANTH KUMAR': '9663852454',
};

export const APPROVERS = Object.keys(APPROVER_PHONES);

export const SALES_EXECUTIVES = [
  'LAKSHMI', 'PAVITHRA', 'RAHUL', 'KEERTHI RAJ', 'KIRAN', 'MANJUNATH', 'DEEPA', 'TEJAN',
];

/** 2-letter code used in the quotation number for each sales executive. */
export const SALES_EXEC_CODES: Record<string, string> = {
  'LAKSHMI': 'LA', 'PAVITHRA': 'PA', 'RAHUL': 'RH', 'KEERTHI RAJ': 'KR',
  'KIRAN': 'KN', 'MANJUNATH': 'MN', 'DEEPA': 'DP', 'TEJAN': 'TJ',
};

// ── sequential quotation number ───────────────────────────────────────────────

const lettersOnly = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

const salesExecCode = (name: string) =>
  SALES_EXEC_CODES[name.trim().toUpperCase()] ?? lettersOnly(name).slice(0, 2);

/** Format: 003_26-27_LA_MYS_JYOTHI  (serial _ year-range _ sales executive[2] _ place[3] _ customer name) */
export function buildQuotationNo(
  serial: number, date: Date, salesExecutive: string, place: string, customerName: string,
  execCode?: string,
): string {
  const year = date.getFullYear();
  const yy   = String(year).slice(-2);
  const yy1  = String(year + 1).slice(-2);
  const name = customerName.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return [
    String(serial).padStart(3, '0'),
    `${yy}-${yy1}`,
    execCode ?? salesExecCode(salesExecutive),
    lettersOnly(place).slice(0, 3),
    name,
  ].filter(Boolean).join('_');
}

/** Read (without incrementing) the serial that the next saved quotation will get. */
export async function peekNextSerial(): Promise<number> {
  const snap = await getDoc(doc(db, 'counters/quotations'));
  return snap.exists() ? (snap.data().value as number) + 1 : 1;
}

/** Atomically claim the next serial (increments the counter). */
export async function nextSerial(): Promise<number> {
  const ref = doc(db, 'counters/quotations');
  let value = 1;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) {
      value = (snap.data().value as number) + 1;
      tx.update(ref, { value: increment(1) });
    } else {
      tx.set(ref, { value: 1 });
    }
  });
  return value;
}

// ── CRUD ─────────────────────────────────────────────────────────────────────

export async function createQuotation(
  data: Omit<Quotation, 'id' | 'quotationNo' | 'createdAt' | 'updatedAt'>,
  claimedSerial?: number,
  manualNo?: string,
): Promise<{ docId: string; quotationNo: string }> {
  let quotationNo = manualNo;
  if (!quotationNo) {
    const serial = claimedSerial ?? await nextSerial();
    quotationNo = buildQuotationNo(
      serial, data.date.toDate(), data.salesExecutive ?? '', data.customerPlace, data.customerName,
    );
  }
  const ref = await addDoc(collection(db, COL), {
    ...data,
    quotationNo,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  void logActivity('quotation.created', quotationNo);
  return { docId: ref.id, quotationNo };
}

/** "024_26-27_LA_MYS_NAME_R2" -> "024_26-27_LA_MYS_NAME" */
const rootNoOf = (no: string) => no.replace(/_R\d+$/, '');
const revisionOf = (no: string) => Number(/_R(\d+)$/.exec(no)?.[1] ?? 0);

/**
 * Saves an edit as a NEW quotation document (old versions are kept untouched).
 * The new one gets the same number with a revision suffix: _R1, _R2, ...
 */
export async function createQuotationRevision(
  sourceNo: string,
  data: Omit<Quotation, 'id' | 'quotationNo' | 'createdAt' | 'updatedAt' | 'rootNo' | 'revision'>,
): Promise<{ docId: string; quotationNo: string }> {
  const rootNo = rootNoOf(sourceNo);
  // Revisions share the original creator, so scope by it (keeps the query allowed by the rules for non-owners)
  const snap = await getDocs(query(
    collection(db, COL), where('rootNo', '==', rootNo), where('createdBy', '==', data.createdBy),
  ));
  const maxRev = Math.max(
    revisionOf(sourceNo),
    ...snap.docs.map(d => (d.data().revision as number | undefined) ?? 0),
  );
  const revision = maxRev + 1;
  const quotationNo = `${rootNo}_R${revision}`;
  const ref = await addDoc(collection(db, COL), {
    ...data,
    quotationNo,
    rootNo,
    revision,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  void logActivity('quotation.edited', `${quotationNo} (revised from ${sourceNo})`);
  return { docId: ref.id, quotationNo };
}

export async function updateQuotation(
  docId: string,
  data: Partial<Omit<Quotation, 'id' | 'quotationNo' | 'createdAt'>>,
): Promise<void> {
  await updateDoc(doc(db, COL, docId), { ...data, updatedAt: serverTimestamp() });
}

/**
 * Finds a quotation by its number (e.g. "024_26-27_KR_TUM_JYO"). If that exact number does not exist it falls back
 * to the newest revision of it (…_R1, …_R2). Pass `onlyCreatedBy` for non-owners: the Firestore rules only let
 * them read their own quotations, so the query has to be scoped to them.
 */
export async function getQuotationByNo(no: string, onlyCreatedBy?: string): Promise<Quotation | null> {
  const wanted = no.trim();
  if (!wanted) return null;
  const scope = onlyCreatedBy ? [where('createdBy', '==', onlyCreatedBy)] : [];
  const toQuotation = (d: { id: string; data: () => unknown }) =>
    ({ ...(d.data() as Omit<Quotation, 'id'>), id: d.id } as Quotation);

  const exact = await getDocs(query(collection(db, COL), where('quotationNo', '==', wanted), ...scope, limit(1)));
  if (!exact.empty) return toQuotation(exact.docs[0]);

  const revisions = await getDocs(query(collection(db, COL), where('rootNo', '==', rootNoOf(wanted)), ...scope));
  if (revisions.empty) return null;
  return revisions.docs.map(toQuotation).sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0))[0];
}

export async function getQuotation(docId: string): Promise<Quotation | null> {
  const snap = await getDoc(doc(db, COL, docId));
  if (!snap.exists()) return null;
  return { ...(snap.data() as Omit<Quotation, 'id'>), id: snap.id } as Quotation;
}

export async function listQuotations(limitN = 100): Promise<Quotation[]> {
  const q = query(collection(db, COL), orderBy('createdAt', 'desc'), limit(limitN));
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ ...(d.data() as Omit<Quotation, 'id'>), id: d.id } as Quotation));
}

export async function listQuotationsByCustomer(customerId: string): Promise<Quotation[]> {
  const q = query(
    collection(db, COL),
    where('customerId', '==', customerId),
    orderBy('createdAt', 'desc'),
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => ({ ...(d.data() as Omit<Quotation, 'id'>), id: d.id } as Quotation));
}
