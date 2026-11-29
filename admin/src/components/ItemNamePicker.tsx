import { EMPTY_PICK, buildItemName, parseItemName } from '../lib/itemOptions';
import type { ItemPick } from '../lib/itemOptions';
import { useDropdownOptions } from '../lib/dropdownOptions';

interface Props {
  name: string;                 // saved item name
  pick?: ItemPick;              // choices made so far (kept on the item so partial picks survive)
  onChange: (pick: ItemPick, name: string) => void;
  className?: string;
}

/** Item type, then material, then finish. Each dropdown appears once the previous one is chosen. */
export default function ItemNamePicker({ name, pick, onChange, className }: Props) {
  const { itemTypes, materials, finishes } = useDropdownOptions();
  const parsed = pick ?? parseItemName(name, itemTypes, materials, finishes);

  // A name typed in an older version that does not follow the pattern is kept until changed
  if (!parsed && name.trim()) {
    return (
      <div className="flex items-center gap-2 mb-3">
        <div className="flex-1 border border-amber-200 rounded-lg px-3 py-2 text-sm bg-white">{name}</div>
        <button type="button" onClick={() => onChange(EMPTY_PICK, '')}
          className="text-xs text-amber-700 hover:underline whitespace-nowrap">Choose from list</button>
      </div>
    );
  }

  const cur = parsed ?? EMPTY_PICK;
  const set = (next: ItemPick) => onChange(next, buildItemName(next));

  return (
    <div className="space-y-2 mb-3">
      <select value={cur.type} className={className}
        onChange={e => set({ type: e.target.value, material: '', finish: '' })}>
        <option value="">Select item (e.g. Pooja Door)</option>
        {itemTypes.map(t => <option key={t} value={t}>{t}</option>)}
      </select>
      {cur.type && (
        <select value={cur.material} className={className}
          onChange={e => set({ ...cur, material: e.target.value, finish: '' })}>
          <option value="">Select material</option>
          {materials.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
      )}
      {cur.type && cur.material && (
        <select value={cur.finish} className={className}
          onChange={e => set({ ...cur, finish: e.target.value })}>
          <option value="">Select finish</option>
          {finishes.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
      )}
    </div>
  );
}
