import type { PermissionKey, PermissionMap, UserProfile, UserRole } from '../types';

export const PERMISSIONS: { key: PermissionKey; label: string; hint: string }[] = [
  { key: 'quotations.view',     label: 'View quotations',     hint: 'See saved quotations' },
  { key: 'quotations.create',   label: 'Create quotations',   hint: 'Create and save new quotations' },
  { key: 'quotations.edit',     label: 'Edit quotations',     hint: 'Edit and revise quotations' },
  { key: 'quotations.delete',   label: 'Delete quotations',   hint: 'Permanently delete quotations' },
  { key: 'quotations.download', label: 'Download / print',    hint: 'Download PDF and print quotations' },
  { key: 'customers.manage',    label: 'Manage customers',    hint: 'Add, edit and delete customers' },
  { key: 'payments.manage',     label: 'Manage payments',     hint: 'Record payments and receipts' },
  { key: 'pricing.manage',      label: 'Pricing & lists',     hint: 'Rates, item lists, GST, packing, discount defaults' },
  { key: 'settings.manage',     label: 'Business settings',   hint: 'Company details, bank details, defaults' },
  { key: 'reports.view',        label: 'View reports',        hint: 'Dashboard totals and all-user reports' },
  { key: 'users.manage',        label: 'Manage users',        hint: 'Owner only — add, disable and delete users' },
];

const ALL: PermissionKey[] = PERMISSIONS.map(p => p.key);

export const ROLE_DEFAULTS: Record<UserRole, PermissionKey[]> = {
  owner: ALL,
  manager: [
    'quotations.view', 'quotations.create', 'quotations.edit', 'quotations.download',
    'customers.manage', 'payments.manage', 'reports.view',
  ],
  staff: [
    'quotations.view', 'quotations.create', 'quotations.download',
  ],
};

export const ROLE_LABELS: Record<UserRole, string> = {
  owner:   'Owner / Admin',
  manager: 'Manager',
  staff:   'Worker / Staff',
};

/** Permissions that can never be granted to a non-owner. */
const OWNER_ONLY: PermissionKey[] = ['users.manage'];

/** Resolve whether a profile holds a permission (role default + per-user override). */
export function hasPermission(profile: UserProfile | null | undefined, key: PermissionKey): boolean {
  if (!profile || profile.active !== true) return false;
  if (profile.role === 'owner') return true;
  if (OWNER_ONLY.includes(key)) return false;
  const override = profile.permissions?.[key];
  if (typeof override === 'boolean') return override;
  return ROLE_DEFAULTS[profile.role]?.includes(key) ?? false;
}

/** Full resolved permission map for a role + overrides (used by the edit form). */
export function resolvePermissions(role: UserRole, overrides?: PermissionMap): Record<PermissionKey, boolean> {
  const out = {} as Record<PermissionKey, boolean>;
  for (const k of ALL) {
    if (role === 'owner') out[k] = true;
    else if (OWNER_ONLY.includes(k)) out[k] = false;
    else out[k] = typeof overrides?.[k] === 'boolean' ? overrides[k]! : ROLE_DEFAULTS[role].includes(k);
  }
  return out;
}

/** Store only the permissions that differ from the role defaults. */
export function diffFromRole(role: UserRole, resolved: Record<PermissionKey, boolean>): PermissionMap {
  if (role === 'owner') return {};
  const out: PermissionMap = {};
  for (const k of ALL) {
    if (OWNER_ONLY.includes(k)) continue;
    const def = ROLE_DEFAULTS[role].includes(k);
    if (resolved[k] !== def) out[k] = resolved[k];
  }
  return out;
}
