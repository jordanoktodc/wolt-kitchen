// One quantity box that takes batches, pans or kilograms and shows the other two.
import { useState, useEffect } from 'react';
import { scaleBases, toBatches, fromBatches, tidy } from './units.js';

export function plural(label, n) { return Number(n) === 1 || !label ? label || 'pan' : /s$/.test(label) ? label : label + 's'; }

export function scaleSummary(recipe, batches) {
  const b = scaleBases(recipe);
  const parts = [`${tidy(batches)} ${Number(batches) === 1 ? 'batch' : 'batches'}`];
  if (b.pans) parts.push(`${tidy(batches * b.pans)} ${plural(recipe.panLabel || 'pan', batches * b.pans)}`);
  if (b.kg) parts.push(`${tidy(batches * b.kg)} kg ${b.weigh.ing.item}`);
  if (b.servings) parts.push(`≈${Math.round(batches * b.servings)} servings`);
  return parts.join(' · ');
}

export function QtyInput({ id, recipe, batches, mode = 'batch', onChange, readOnly }) {
  const b = scaleBases(recipe);
  const m = (mode === 'pan' && !b.pans) || (mode === 'kg' && !b.kg) ? 'batch' : mode;
  const shown = fromBatches(batches, m, recipe);
  const [text, setText] = useState(tidy(shown));
  useEffect(() => { setText(tidy(fromBatches(batches, m, recipe))); }, [batches, m, recipe]);
  const commit = (value, newMode = m) => { const nb = toBatches(value, newMode, recipe); if (Math.abs(nb - (Number(batches) || 0)) > 1e-9 || newMode !== mode) onChange(nb, newMode); };
  if (readOnly) return <span className="qty-ro"><b>{tidy(shown)}</b> {m === 'pan' ? plural(recipe?.panLabel || 'pan', shown) : m === 'kg' ? 'kg' : Number(shown) === 1 ? 'batch' : 'batches'}</span>;
  return <span className="qty-in">
    <input id={id} type="number" min="0" step="any" inputMode="decimal" aria-label="Quantity" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => commit(text)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    <select id={id + '-m'} aria-label="Measured in" value={m} onChange={(e) => { const nm = e.target.value; onChange(Number(batches) || 0, nm); }}>
      <option value="batch">batches</option>
      <option value="pan" disabled={!b.pans}>{plural(recipe?.panLabel || 'pan', 2)}{b.pans ? '' : ' (set on recipe)'}</option>
      <option value="kg" disabled={!b.kg}>kg{b.kg ? ' ' + b.weigh.ing.item.split(/[,(]/)[0].slice(0, 24) : ' (no weighed ingredient)'}</option>
    </select>
  </span>;
}
