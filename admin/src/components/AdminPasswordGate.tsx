import { useState } from 'react';

/**
 * SHA-256 of the Admin Dashboard password (the password itself is not stored in the code).
 * To change the password, run in a terminal:
 *   node -e "console.log(require('crypto').createHash('sha256').update('NEW_PASSWORD').digest('hex'))"
 * and paste the result here.
 */
const PASSWORD_SHA256 = 'ed52faf785506bfbdacbbeb6c8067697c483959ef0220a4320ab8f1661ed64c5';

const SESSION_KEY = 'adminDashboardUnlocked';

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Asks for the admin password; one password unlocks both Admin Dashboard and Settings for the browser tab session. */
export default function AdminPasswordGate({ children, title = 'Admin Dashboard' }: {
  children: (lock: () => void) => React.ReactNode;
  title?: string;
}) {
  const [unlocked, setUnlocked] = useState(() => sessionStorage.getItem(SESSION_KEY) === '1');
  const [password, setPassword] = useState('');
  const [error,    setError]    = useState('');
  const [checking, setChecking] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    setError('');
    try {
      if (await sha256Hex(password) === PASSWORD_SHA256) {
        sessionStorage.setItem(SESSION_KEY, '1');
        setUnlocked(true);
        setPassword('');
      } else {
        setError('Incorrect password.');
      }
    } finally {
      setChecking(false);
    }
  }

  function lock() {
    sessionStorage.removeItem(SESSION_KEY);
    setUnlocked(false);
  }

  if (unlocked) return <>{children(lock)}</>;

  return (
    <div className="max-w-sm mx-auto mt-16">
      <form onSubmit={submit} className="bg-white border border-[#ede5d4] rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-gray-800">{title}</h2>
          <p className="text-xs text-gray-500 mt-1">Enter the admin password to continue.</p>
        </div>
        <input type="password" value={password} onChange={e => setPassword(e.target.value)} autoFocus
          placeholder="Password"
          className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-gray-50 focus:outline-none focus:border-amber-500" />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button type="submit" disabled={checking || !password}
          className="w-full py-2.5 rounded-lg text-sm font-bold text-white bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-90 disabled:opacity-50">
          {checking ? 'Checking...' : 'Unlock'}
        </button>
      </form>
    </div>
  );
}
