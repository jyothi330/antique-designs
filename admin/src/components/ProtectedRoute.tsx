import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import type { PermissionKey } from '../types';

interface Props {
  children: React.ReactNode;
  /** If supplied, only users holding this permission are admitted; others see 403. */
  permission?: PermissionKey;
  /** Owner-only route. */
  ownerOnly?: boolean;
}

function Notice({ icon, title, tone, children, action }: {
  icon: string; title: string; tone: 'red' | 'amber'; children: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f7f3ec] px-4">
      <div className={`bg-white border ${tone === 'red' ? 'border-red-200' : 'border-amber-200'} rounded-2xl p-8 max-w-sm w-full text-center shadow`}>
        <div className="text-4xl mb-3">{icon}</div>
        <h2 className="font-semibold text-gray-800 mb-2">{title}</h2>
        <p className="text-sm text-gray-500">{children}</p>
        {action}
      </div>
    </div>
  );
}

/**
 * Wraps any route that requires an active, authenticated session.
 *
 * - While auth state is loading → shows a full-screen spinner.
 * - Account disabled by the owner → "account has been deactivated" notice.
 * - Unauthenticated → redirects to /login, preserving the intended URL.
 * - Missing permission → access-denied notice.
 *
 * This is a UI convenience only; real enforcement is in firestore.rules.
 */
export default function ProtectedRoute({ children, permission, ownerOnly }: Props) {
  const { firebaseUser, profile, loading, deactivated, clearDeactivated, can, isOwner } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f7f3ec]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-brand-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Loading…</p>
        </div>
      </div>
    );
  }

  // Disabled by the owner (session already revoked client-side)
  if (deactivated) {
    return (
      <Notice
        icon="⛔" title="Account Deactivated" tone="amber"
        action={
          <button
            onClick={clearDeactivated}
            className="mt-5 text-sm text-amber-700 font-semibold hover:underline"
          >
            Back to sign in
          </button>
        }
      >
        Your account has been deactivated. Please contact the owner to regain access.
      </Notice>
    );
  }

  // Not signed in at all
  if (!firebaseUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Signed in but profile doesn't exist in Firestore (unprovisioned account)
  if (!profile) {
    return (
      <Notice icon="🔒" title="Account Not Provisioned" tone="red">
        Your login exists but has no user profile, or you do not have access.
        Ask the owner to add you under Users.
      </Notice>
    );
  }

  if ((ownerOnly && !isOwner) || (permission && !can(permission))) {
    return (
      <Notice icon="🚫" title="Access Denied" tone="red">
        You do not have permission to open this section. Ask the owner to grant access.
      </Notice>
    );
  }

  return <>{children}</>;
}
