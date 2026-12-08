import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { ITEM_TYPES, ITEM_MATERIALS, ITEM_FINISHES, SUB_PARTS, SUB_THICKNESS, DEFAULT_RATES } from './itemOptions';
import { APPROVER_PHONES, SALES_EXECUTIVES, SALES_EXEC_CODES } from './quotations';

/** Every dropdown used by the quotation forms. The Admin page edits this document. */
export interface DropdownOptions {
  approvers:       { name: string; phone: string }[];
  salesExecutives: { name: string; code: string }[];
  itemTypes:       string[];
  materials:       string[];
  finishes:        string[];
  parts:           string[];
  thicknesses:     string[];
  /** Ready-made descriptions offered on Create Invoice ("Description of Goods"). */
  invoiceItems:    string[];
  /** BRASS price of one sqft, keyed "<Solid|Grill per sqft>|<thickness>" (see rateKey). White metal = 60% of it. */
  rates:           Record<string, number>;
}

export const DEFAULT_OPTIONS: DropdownOptions = {
  approvers:       Object.entries(APPROVER_PHONES).map(([name, phone]) => ({ name, phone })),
  salesExecutives: SALES_EXECUTIVES.map(name => ({ name, code: SALES_EXEC_CODES[name] ?? name.slice(0, 2) })),
  itemTypes:       ITEM_TYPES,
  materials:       ITEM_MATERIALS,
  finishes:        ITEM_FINISHES,
  parts:           SUB_PARTS,
  thicknesses:     SUB_THICKNESS,
  invoiceItems:    ['Brass Artware & Square'],
  rates:           DEFAULT_RATES,
};

const DOC_REF = () => doc(db, 'appConfig', 'dropdowns');

/** Saved lists merged over the defaults (a list that was never saved keeps its defaults). */
export async function loadDropdownOptions(): Promise<DropdownOptions> {
  try {
    const snap = await getDoc(DOC_REF());
    if (!snap.exists()) return DEFAULT_OPTIONS;
    const saved = snap.data() as Partial<DropdownOptions>;
    // Rates you set on the Admin page win; the built-in price list fills any gaps
    return { ...DEFAULT_OPTIONS, ...saved, rates: { ...DEFAULT_RATES, ...(saved.rates ?? {}) } };
  } catch {
    return DEFAULT_OPTIONS;
  }
}

export async function saveDropdownOptions(options: DropdownOptions, uid: string): Promise<void> {
  await setDoc(DOC_REF(), { ...options, updatedBy: uid, updatedAt: serverTimestamp() });
  cached = options;
  listeners.forEach(fn => fn(options));
}

// One shared copy so every picker on the page uses the same lists without refetching.
let cached: DropdownOptions | null = null;
let inflight: Promise<DropdownOptions> | null = null;
const listeners = new Set<(o: DropdownOptions) => void>();

/** The current dropdown lists: defaults on the first render, then the saved ones once loaded. */
export function useDropdownOptions(): DropdownOptions {
  const [options, setOptions] = useState<DropdownOptions>(cached ?? DEFAULT_OPTIONS);

  useEffect(() => {
    listeners.add(setOptions);
    if (!cached) {
      inflight ??= loadDropdownOptions().then(o => { cached = o; return o; });
      inflight.then(setOptions);
    }
    return () => { listeners.delete(setOptions); };
  }, []);

  return options;
}
