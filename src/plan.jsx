// One quantity box for a recipe or an event dish: people, main amount (kg / L / pieces) or serve pans.
import { useState, useEffect } from 'react';
import { amountForPeople, peopleForAmount, sizes, unitWord, stageLabel, plural, tidy } from './plan.js';

export function AmountInput({ id, recipe, amount, mode = 'amount', onChange, readOnly, sameShare = 1, auto = false }) {
  const s = sizes(recipe);
  const hasPP = Number(recipe?.perPerson) > 0;
  const m = mode === 'auto' && !auto ? 'amount' : (mode === 'people' && !hasPP) || (mode === 'serve' && !s.serve) || !['auto', 'people', 'amount', 'serve'].includes(mode) ? 'amount' : mode;
  const shown = m === 'people' ? peopleForAmount(recipe, amount, sameShare) : m === 'serve' ? amount / s.serve : amount;
  const [text, setText] = useState(tidy(shown, m === 'people' ? 0 : 2));
  useEffect(() => { setText(tidy(shown, m === 'people' ? 0 : 2)); }, [shown, m]);
  const toAmount = (v, mm) => (mm === 'people' ? amountForPeople(recipe, v, sameShare) : mm === 'serve' ? v * s.serve : v);
  const commit = (value) => {
    const v = Number(String(value).replace(/,/g, '')) || 0;
    const mm = m === 'auto' ? 'amount' : m;
    const next = toAmount(v, mm);
    if (Math.abs(next - amount) > 1e-6 || mm !== mode) onChange(next, mm);
  };
  const unitName = (mm) => (mm === 'people' ? 'people' : mm === 'serve' ? plural(stageLabel(recipe, 'serve'), 2) : recipe?.measure === 'pcs' ? plural(recipe.mainLabel || 'piece', 2) : unitWord(recipe));
  if (readOnly) return <span className="qty-ro"><b>{tidy(shown, m === 'people' ? 0 : 2)}</b> {m === 'auto' ? unitName('amount') + ' (from guests)' : unitName(m)}</span>;
  return <span className="qty-in">
    <input id={id} type="text" inputMode="decimal" aria-label="Quantity" className={m === 'auto' ? 'auto' : ''} value={text}
      onChange={(e) => setText(e.target.value)} onBlur={() => text !== tidy(shown, m === 'people' ? 0 : 2) && commit(text)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    <select id={id + '-m'} aria-label="Measured in" value={m} onChange={(e) => onChange(amount, e.target.value)}>
      {auto && <option value="auto">{unitName('amount')} · from guests</option>}
      <option value="amount">{unitName('amount')}</option>
      <option value="people" disabled={!hasPP}>people{hasPP ? '' : ' (set per person)'}</option>
      <option value="serve" disabled={!s.serve}>{s.serve ? unitName('serve') : 'serve pans (set size)'}</option>
    </select>
  </span>;
}
