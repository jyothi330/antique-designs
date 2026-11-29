import { useState, useEffect } from 'react';
import { collection, query, orderBy, limit, where, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import type { Quotation } from '../types';

const ms = (q: Quotation) => q.createdAt?.toMillis?.() ?? 0;

/**
 * Owner: every quotation. Everyone else: only the ones they created.
 * (Firestore rules enforce the same split — this query is scoped to match them.)
 */
export function useQuotations(limitN = 100) {
  const { profile, isOwner } = useAuth();
  const uid = profile?.uid;
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    // Non-owner: filter by creator only and sort here, so no composite index is needed.
    const q = isOwner
      ? query(collection(db, 'quotations'), orderBy('createdAt', 'desc'), limit(limitN))
      : query(collection(db, 'quotations'), where('createdBy', '==', uid));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs.map(d => ({ ...(d.data() as Omit<Quotation,'id'>), id: d.id } as Quotation));
        if (!isOwner) rows.sort((a, b) => ms(b) - ms(a));
        setQuotations(isOwner ? rows : rows.slice(0, limitN));
        setError(null);
        setLoading(false);
      },
      (err) => { setError(err.message); setLoading(false); },
    );
    return unsub;
  }, [limitN, uid, isOwner]);

  return { quotations, loading, error };
}
