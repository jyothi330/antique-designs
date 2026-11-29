import { buildSubDesc, parseSubDesc, RATE_TYPES, SHAPES } from '../lib/itemOptions';
import { useDropdownOptions } from '../lib/dropdownOptions';

interface Props {
  desc: string;
  onChange: (desc: string) => void;
  /** Pricing method of this row (Solid / Grill per sqft; '' = manual). Shown only after a thickness is chosen. */
  rateType?: string;
  onRateTypeChange?: (rateType: string) => void;
  /** Shape dropdown: only shown while the row is priced per sqft. */
  shape?: string;
  onShapeChange?: (shape: string) => void;
  className?: string;
}

/** Description, then thickness, then (once a thickness is chosen) the pricing method, then the shape for per-sqft rows. */
export default function SubDescPicker({ desc, onChange, rateType, onRateTypeChange, shape, onShapeChange, className }: Props) {
  const { parts, thicknesses } = useDropdownOptions();
  const parsed = desc.trim() ? parseSubDesc(desc, parts, thicknesses) : { part: '', thickness: '' };

  // A description typed in an older version that is not in the list stays until changed
  if (!parsed) {
    return (
      <div className="col-span-4 text-xs">
        <div className="border border-gray-200 rounded px-2 py-1.5 bg-white">{desc}</div>
        <button type="button" onClick={() => onChange('')}
          className="text-amber-700 hover:underline mt-0.5">Choose from list</button>
      </div>
    );
  }

  return (
    <div className="col-span-4 space-y-1">
      <select value={parsed.part} className={className}
        onChange={e => onChange(buildSubDesc({ part: e.target.value, thickness: '' }))}>
        <option value="">Description</option>
        {parts.map(p => <option key={p} value={p}>{p}</option>)}
      </select>
      {parsed.part && (
        <select value={parsed.thickness} className={className}
          onChange={e => onChange(buildSubDesc({ part: parsed.part, thickness: e.target.value }))}>
          <option value="">Thickness</option>
          {thicknesses.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      )}
      {parsed.part && parsed.thickness && onRateTypeChange && (
        <select value={rateType ?? ''} className={className} onChange={e => onRateTypeChange(e.target.value)}>
          <option value="">Pricing: manual (no per sqft)</option>
          {RATE_TYPES.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
      )}
      {rateType && onShapeChange && (
        <select value={shape || SHAPES[0]} className={className} onChange={e => onShapeChange(e.target.value)}>
          {SHAPES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
      )}
    </div>
  );
}
