import { parseSize, buildSize } from '../lib/itemOptions';

interface Props {
  size: string;
  hint?: string;   // small note under the boxes (calculated area / rate)
  onChange: (size: string) => void;
  className?: string;
}

const digits = (v: string) => v.replace(/[^\d.]/g, '');

/** Width and Length boxes (inches) that together make the size text, e.g. 18" × 24". */
export default function SizePicker({ size, hint, onChange, className }: Props) {
  const parsed = parseSize(size);

  // A size typed in an older version that is not "width x length" stays editable as text
  if (!parsed) {
    return (
      <input className={'col-span-3 ' + className} value={size}
        onChange={e => onChange(e.target.value)} placeholder='18"x24"' />
    );
  }

  return (
    <div className="col-span-3">
      <div className="flex items-center gap-1">
        <input className={className + ' min-w-0 text-center'} inputMode="decimal" value={parsed.w}
          onChange={e => onChange(buildSize(digits(e.target.value), parsed.l))} placeholder="Width" />
        <span className="text-xs text-gray-400">&times;</span>
        <input className={className + ' min-w-0 text-center'} inputMode="decimal" value={parsed.l}
          onChange={e => onChange(buildSize(parsed.w, digits(e.target.value)))} placeholder="Length" />
      </div>
      {hint && <div className="text-[11px] text-gray-500 mt-1 text-center leading-tight">{hint}</div>}
    </div>
  );
}
