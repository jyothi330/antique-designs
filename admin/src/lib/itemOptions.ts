export const ITEM_TYPES = [
  'Pooja Door', 'Main Door', 'Room Door', 'Balcony Door', 'Wall Mural',
  'Name Plate', 'Railings', 'Gate', 'Partition', 'Vaskal',
];

export const ITEM_MATERIALS = ['Brass Metal Casting', 'White Metal Casting', 'Copper Metal Casting'];

export const ITEM_FINISHES = [
  'With Antique Finish', 'With Brass Antique Finish', 'With Copper Antique Finish', 'With Patina Finish',
];

export interface ItemPick { type: string; material: string; finish: string; }

export const EMPTY_PICK: ItemPick = { type: '', material: '', finish: '' };

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** "Pooja Door : in Brass metal casting with antique finish" (same style as before). */
export function buildItemName({ type, material, finish }: ItemPick): string {
  if (!type || !material || !finish) return '';
  return `${type} : in ${sentence(material)} ${finish.toLowerCase()}`;
}

/** Reads a saved name back into its three parts; null when it does not follow the pattern. */
export function parseItemName(
  name: string,
  types: string[] = ITEM_TYPES, materials: string[] = ITEM_MATERIALS, finishes: string[] = ITEM_FINISHES,
): ItemPick | null {
  for (const type of types)
    for (const material of materials)
      for (const finish of finishes)
        if (buildItemName({ type, material, finish }).toLowerCase() === name.trim().toLowerCase())
          return { type, material, finish };
  return null;
}

// -- sub-item description: part + thickness ----------------------------------

export const SUB_PARTS = [
  'Borders', 'Accessories', 'Pillars', 'Arch', 'Handles', 'Astalakshmi Accessories',
  'Dashavathara', 'Grills', 'Studs', 'Shanka Chakra Name', 'God Accessories',
  'Peacock Accessories', 'Round Accessories', 'Square Accessories',
];

export const SUB_THICKNESS = ['6mm', '8mm', '10mm', '12mm', '15mm', '18mm', '1 inch', '2 inch', '3 inch', '4 inch'];

export interface SubPick { part: string; thickness: string; }

/** "Borders : in 6mm Thickness" (just "Borders" while no thickness is chosen). */
export function buildSubDesc({ part, thickness }: SubPick): string {
  if (!part) return '';
  return thickness ? `${part} : in ${thickness} Thickness` : part;
}

/** Splits a saved description back into part + thickness; null when it is not one of the list options. */
export function parseSubDesc(
  desc: string, parts: string[] = SUB_PARTS, thicknesses: string[] = SUB_THICKNESS,
): SubPick | null {
  const d = desc.trim().toLowerCase();
  for (const part of parts) {
    if (part.toLowerCase() === d) return { part, thickness: '' };
    for (const thickness of thicknesses)
      if (buildSubDesc({ part, thickness }).toLowerCase() === d) return { part, thickness };
  }
  return null;
}

// -- size: width x length -----------------------------------------------------

const SIZE_RE = /^\s*([\d.]*)\s*(?:"|'|in|ft)?\s*[x×*]\s*([\d.]*)\s*(?:"|'|in|ft)?\s*$/i;

/** `18" × 24"` -> { w: '18', l: '24' }; null when the text is not a width x length pair. */
export function parseSize(size: string): { w: string; l: string } | null {
  if (!size.trim()) return { w: '', l: '' };
  const m = SIZE_RE.exec(size);
  return m ? { w: m[1], l: m[2] } : null;
}

/** Width + length -> the text stored and printed, e.g. `18" × 24"` (blank while both are empty). */
export function buildSize(w: string, l: string): string {
  if (!w && !l) return '';
  return `${w}${w ? '"' : ''} × ${l}${l ? '"' : ''}`;
}



// -- per-sqft pricing ---------------------------------------------------------

/** Pricing method chosen per description row (after its thickness); the row is then priced per sqft. Blank = manual. */
export const RATE_TYPES = ['Solid per sqft', 'Grill per sqft'];

export const SHAPES = ['Square / Rectangle', 'Half Round', 'Full Round'];

/** Rates are stored as { "Solid per sqft|6mm": 12650 } = BRASS price of one sqft for that pricing type + thickness. */
export const rateKey = (rateType: string, thickness: string) => `${rateType}|${thickness}`;

/** Brass Metal Casting price list. Grill 1 / 2 / 3 inch are left out on purpose: they are entered by hand. */
export const DEFAULT_RATES: Record<string, number> = {
  [rateKey('Solid per sqft', '6mm')]: 12650,
  [rateKey('Solid per sqft', '8mm')]: 13750,
  [rateKey('Solid per sqft', '10mm')]: 14850,
  [rateKey('Solid per sqft', '12mm')]: 15950,
  [rateKey('Solid per sqft', '15mm')]: 17600,
  [rateKey('Solid per sqft', '18mm')]: 19250,
  [rateKey('Solid per sqft', '1 inch')]: 22000,
  [rateKey('Solid per sqft', '2 inch')]: 27500,
  [rateKey('Solid per sqft', '3 inch')]: 33000,
  [rateKey('Grill per sqft', '6mm')]: 10000,
  [rateKey('Grill per sqft', '8mm')]: 10500,
  [rateKey('Grill per sqft', '10mm')]: 11500,
  [rateKey('Grill per sqft', '12mm')]: 13200,
  [rateKey('Grill per sqft', '15mm')]: 14300,
  [rateKey('Grill per sqft', '18mm')]: 16500,
};

/** White Metal Casting is 40% cheaper than Brass. Other materials (e.g. Copper) have no list: price by hand. */
export function materialFactor(itemName: string): number | null {
  if (/white/i.test(itemName)) return 0.6;
  if (/brass/i.test(itemName)) return 1;
  return null;
}

const positive = (v: string): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** pi as used on the price sheet (3.14, not Math.PI). */
const PI = 3.14;

/**
 * Area in SQ FT of a piece whose size is typed in INCHES. Returns 0 while the size is empty, zero or invalid.
 *  - Square / Rectangle : (W x L) / 144
 *  - Half Round         : (1/2) x pi x r^2 = pi x d^2 / 8, then / 144   (d = diameter, typed in the Width box)
 *  - Full Round         : pi x r^2 = pi x d^2 / 4, then / 144            (d = diameter, typed in the Width box)
 */
export function areaSqft(shape: string | undefined, size: string): number {
  const parsed = parseSize(size);
  if (!parsed) return 0;
  const w = positive(parsed.w);
  const l = positive(parsed.l);
  if (shape === 'Full Round') return w ? (PI * w * w) / 4 / 144 : 0;
  if (shape === 'Half Round') return w ? (PI * w * w) / 8 / 144 : 0;
  if (!w || !l) return 0;
  return (w * l) / 144;
}

export interface PriceBreakdown {
  area: number;          // sq ft, 0 when the size is not usable
  rate: number | null;   // Rs per sq ft actually applied (white metal discount included); null = no list price -> manual
  unit: number | null;   // area x rate, null when either is missing
}

/** Rate (material + thickness + pricing type) and area -> unit price. Nothing here guesses: missing input = null. */
export function priceBreakdown(
  sub: { desc: string; size: string; shape?: string },
  rateType: string | undefined, itemName: string,
  rates: Record<string, number>, parts: string[], thicknesses: string[],
): PriceBreakdown {
  const area = areaSqft(sub.shape, sub.size);
  const factor = materialFactor(itemName);
  const thickness = parseSubDesc(sub.desc, parts, thicknesses)?.thickness;
  const base = rateType && thickness ? rates[rateKey(rateType, thickness)] : undefined;
  const rate = base && factor !== null ? Math.round(base * factor * 100) / 100 : null;
  // Area is converted to sq ft BEFORE the rate is applied. Kept to 4 decimals so qty x price stays exact to the paisa.
  const unit = rate !== null && area > 0 ? Math.round(area * rate * 10000) / 10000 : null;
  return { area, rate, unit };
}

/**
 * Unit price text to put in the row after something changed.
 * Per-sqft rows follow the formula (blank while the size is unusable); rows with no list price keep the typed value
 * (or are cleared when `clearManual`, e.g. the thickness just changed to one that has no list price).
 */
export function nextUnitPrice(
  sub: { desc: string; size: string; shape?: string; unitPrice: string },
  rateType: string | undefined, itemName: string,
  rates: Record<string, number>, parts: string[], thicknesses: string[],
  clearManual = false,
): string {
  if (!rateType) return sub.unitPrice;
  const b = priceBreakdown(sub, rateType, itemName, rates, parts, thicknesses);
  if (b.rate === null) return clearManual ? '' : sub.unitPrice;
  return b.unit !== null ? String(b.unit) : '';
}

export interface PricedRow {
  desc: string;
  size: string;
  shape: string;
  unitPrice: string;
  rateType?: string;   // '' / undefined = manual pricing (no per sqft)
}

/**
 * Applies the pricing rules to a description row after `field` was changed (`next` already holds the new value).
 *  - The pricing method only exists while a thickness is chosen: if the description no longer has one, the method,
 *    the shape and the calculated price are cleared.
 *  - Changing the thickness keeps the pricing method and re-prices the row (no list price -> price is cleared to be typed).
 *  - Switching to a per-sqft method re-prices the row; switching to manual keeps the typed price and drops the shape.
 *  - Manual pricing never calculates from the size.
 * Typing the unit price, qty or amount is not handled here: those never trigger a re-price.
 */
export function applyPricingRules<T extends PricedRow>(
  next: T, field: string, itemName: string,
  rates: Record<string, number>, parts: string[], thicknesses: string[],
): T {
  const out = { ...next };
  if (field === 'desc' && out.rateType && !parseSubDesc(out.desc, parts, thicknesses)?.thickness) {
    out.rateType = '';
    out.shape = '';
    out.unitPrice = '';
    return out;
  }
  if (field === 'rateType' && !out.rateType) {
    out.shape = '';
    return out;
  }
  out.unitPrice = nextUnitPrice(out, out.rateType, itemName, rates, parts, thicknesses, field === 'desc' || field === 'rateType');
  return out;
}

/** One-line note shown under the size boxes, e.g. "Area 1.4583 sq ft x Rs 12,650 / sq ft". */
export function priceNote(b: PriceBreakdown, shape?: string): string | undefined {
  const parts: string[] = [];
  if (b.area > 0) parts.push(`Area ${b.area.toFixed(4)} sq ft`);
  if (b.rate !== null) parts.push(`₹${b.rate.toLocaleString('en-IN')} / sq ft`);
  const note = parts.join(' × ');
  if (shape !== 'Full Round' && shape !== 'Half Round') return note || undefined;
  const diameter = 'Width = diameter (length not used)';
  return note ? `${diameter}. ${note}` : diameter;
}
