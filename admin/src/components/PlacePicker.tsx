import { useState } from 'react';
import { INDIA_PLACES, INDIA_STATES } from '../lib/indiaPlaces';

interface Props {
  /** Selected district (the place name that gets saved). */
  value: string;
  onChange: (district: string) => void;
  className?: string;
}

/** State dropdown, then a district dropdown filtered to that state. */
export default function PlacePicker({ value, onChange, className }: Props) {
  const [picked, setPicked] = useState('');

  // The state is whichever the user picked; otherwise work it out from the saved district
  const state =
    picked && (!value || INDIA_PLACES[picked].includes(value))
      ? picked
      : INDIA_STATES.find(s => INDIA_PLACES[s].includes(value)) ?? '';

  const districts = INDIA_PLACES[state] ?? [];
  // A saved place that is not in the list (older quotations) stays selectable
  const options = value && !districts.includes(value) ? [value, ...districts] : districts;

  return (
    <div className="space-y-2">
      <select value={state} className={className}
        onChange={e => { setPicked(e.target.value); onChange(''); }}>
        <option value="">Select state</option>
        {INDIA_STATES.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
      <select value={value} className={className} disabled={!state && !value}
        onChange={e => onChange(e.target.value)}>
        <option value="">{state ? 'Select district' : 'Select a state first'}</option>
        {options.map(d => <option key={d} value={d}>{d}</option>)}
      </select>
    </div>
  );
}
