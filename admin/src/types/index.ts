import { Timestamp } from 'firebase/firestore';

// ─────────────────────────────────────────────────────────────────────────────
// USER / AUTH
// ─────────────────────────────────────────────────────────────────────────────

export type UserRole = 'owner' | 'manager' | 'staff';

/** Permission keys — see lib/permissions.ts for the labels and role defaults */
export type PermissionKey =
  | 'quotations.view'
  | 'quotations.create'
  | 'quotations.edit'
  | 'quotations.delete'
  | 'quotations.download'
  | 'customers.manage'
  | 'payments.manage'
  | 'pricing.manage'
  | 'settings.manage'
  | 'reports.view'
  | 'users.manage';

export type PermissionMap = Partial<Record<PermissionKey, boolean>>;

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  /** Per-user overrides on top of the role defaults. Owner always has everything. */
  permissions?: PermissionMap;
  lastLoginAt?: Timestamp;
  createdBy?: string;
  createdAt: Timestamp;
  updatedAt?: Timestamp;
  disabledAt?: Timestamp | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// CUSTOMER
// ─────────────────────────────────────────────────────────────────────────────

export interface Customer {
  id: string;
  name: string;
  place: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
  createdBy: string;       // uid
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────
// PRODUCT
// ─────────────────────────────────────────────────────────────────────────────

export type ProductStatus = 'active' | 'inactive';

export const PRODUCT_CATEGORIES = [
  'Main Doors',
  'Panel Accessories',
  'Grill Accessories',
  'Studs',
  'Vaskal Accessories',
  'Other',
] as const;

export type ProductCategory = typeof PRODUCT_CATEGORIES[number];

export interface ProductImage {
  /** Firebase Storage path — e.g. products/{productId}/{filename} */
  storagePath: string;
  /** Signed / download URL — refreshed at display time */
  downloadUrl: string;
  filename: string;
  uploadedAt: Timestamp;
  uploadedBy: string;   // uid
}

export interface Product {
  id: string;
  /** Human-readable product name — required */
  name: string;
  /** Must match a value from PRODUCT_CATEGORIES */
  category: string;
  description?: string;
  /** Width × Height in mm or inches — e.g. "18\" × 24\"" */
  dimensions?: string;
  /** Thickness in mm — e.g. "10" */
  thickness?: string;
  /** Unit label for quotation lines — e.g. "per panel", "per door", "per sqft" */
  unit: string;
  /**
   * Price stored in paise (integer) to avoid floating-point errors.
   * Display: divide by 100 → format as INR.
   * E.g. ₹40,500 is stored as 4050000.
   */
  pricePaise: number;
  hsnCode?: string;
  images: ProductImage[];
  status: ProductStatus;
  /** Set to false to hide from new quotations without deleting history */
  activeForQuotations: boolean;
  createdBy: string;    // uid
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ── Price helpers (no floating-point risk) ───────────────────────────────────
/** Convert rupees (number input) → paise integer */
export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}
/** Convert paise integer → display string e.g. "₹40,500.00" */
export function paiseToRupees(paise: number): string {
  return '₹' + (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// QUOTATION
// ─────────────────────────────────────────────────────────────────────────────

export type QuotationStatus = 'draft' | 'pending' | 'approved' | 'rejected';

export interface QuotationSubItem {
  desc: string;
  size?: string;
  rateType?: string;      // Solid per sqft | Grill per sqft (blank = manual pricing); chosen per row after its thickness
  shape?: string;         // Square / Rectangle | Half Round | Full Round (rows with a per-sqft rate type)
  unitPrice: number;
  qty: number;
  amount: number;         // unitPrice * qty — denormalised for display
}

export interface QuotationItem {
  name: string;
  rateType?: string;      // legacy: older quotations stored one pricing type for the whole item; now it is per sub-item row
  image?: string;         // item photo as a small JPEG data URL (see lib/imageUtils.ts)
  subItems: QuotationSubItem[];
}

/** Hand-filled details printed on the receipt page of the quotation PDF. Blank = leave the dotted line / use the automatic value. */
export interface ReceiptFields {
  no: string;
  date: string;         // yyyy-mm-dd
  receivedFrom: string; // blank -> customer name
  amount: string;       // blank -> advance (advance % of grand total)
  paymentRef: string;   // cash / cheque / D.D. no.
  dated: string;        // yyyy-mm-dd
  drawnOn: string;
  towards: string;
}

export interface Quotation {
  id: string;
  quotationNo: string;
  rootNo?: string;        // number of the original quotation (same for all its revisions)
  revision?: number;      // 0/undefined = original, 1 = first edit, ...
  customerId: string;
  customerName: string;   // denormalised for list views
  customerPlace: string;
  customerPhone?: string;
  hsnCode: string;
  items: QuotationItem[];
  subtotal: number;
  packingCharge: number;
  gstPercent: number;
  gstAmount: number;
  discount?: number;
  grandTotal: number;
  approvedBy: string;
  approverPhone: string;
  salesExecutive?: string;
  receipt?: ReceiptFields;
  status: QuotationStatus;
  date: Timestamp;
  validUntil: Timestamp;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────
// ORDER
// ─────────────────────────────────────────────────────────────────────────────

export type OrderStatus =
  | 'design_review'
  | 'materials_ordered'
  | 'in_production'
  | 'quality_check'
  | 'ready_to_ship'
  | 'delivered'
  | 'cancelled';

export interface Order {
  id: string;
  quotationId: string;
  quotationNo: string;
  customerId: string;
  customerName: string;
  productSummary: string;
  amount: number;
  status: OrderStatus;
  expectedDelivery: Timestamp;
  notes?: string;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────
// PAYMENT
// ─────────────────────────────────────────────────────────────────────────────

export type PaymentStatus  = 'pending' | 'received' | 'failed' | 'refunded';
export type PaymentMode    = 'cash' | 'cheque' | 'upi' | 'credit_card' | 'neft' | 'rtgs' | 'other';
export type PaymentType    = 'advance_75' | 'advance' | 'balance_25' | 'full' | 'partial' | 'other';

export interface Payment {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  amount: number;
  type: PaymentType;
  mode: PaymentMode;
  status: PaymentStatus;
  referenceNo?: string;
  notes?: string;
  date: Timestamp;
  createdBy: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────
// SETTINGS
// ─────────────────────────────────────────────────────────────────────────────

export interface AppSettings {
  companyName: string;
  gstNumber: string;
  address: string;
  email: string;
  website: string;
  phones: string[];
  bankName: string;
  bankAccount: string;
  bankIfsc: string;
  bankBranch: string;
  defaultHsnCode: string;
  defaultGstPercent: number;
  defaultValidityDays: number;
  defaultPackingCharge: number;
  advancePercent: number;
  deliveryLeadDays: number;
  updatedBy: string;
  updatedAt: Timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────
// AUDIT LOG
// ─────────────────────────────────────────────────────────────────────────────

export type AuditAction =
  | 'login'
  | 'quotation.created'
  | 'quotation.edited'
  | 'quotation.downloaded'
  | 'user.created'
  | 'user.activated'
  | 'user.disabled'
  | 'user.updated'
  | 'user.permissions_changed'
  | 'user.deleted'
  | 'user.password_reset';

export interface AuditLog {
  id: string;
  uid: string;
  userName: string;
  userEmail: string;
  action: AuditAction;
  details: string;          // short human-readable text, e.g. quotation number or target user
  createdAt: Timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────
// COUNTER  (for sequential IDs like Q-001, O-001)
// ─────────────────────────────────────────────────────────────────────────────

export interface Counter {
  name: string;   // 'quotations' | 'orders' | 'customers'
  value: number;
}
