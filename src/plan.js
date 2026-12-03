// Recipes by stage. Everything scales from the main ingredient's raw amount (as bought) in kg, L or pieces:
//   per person (as the only dish of its kind) → purchase units (rub per pack) → cook pans → serve pans (sauce per tray).
// Every ingredient line has a `stage`: main (qty = its share of the main ingredient), purchase, cook, serve
// (qty per one of those units) or amount (qty per kg / L / piece).
import { weighIng, versionIngredients } from './units.js';

export const MEASURES = {
  kg: { word: 'kg', unit: 'kg', per: 'per kg' },
  L: { word: 'L', unit: 'L', per: 'per L' },
  pcs: { word: 'pieces', unit: null, per: 'per piece' },
};
export const STAGES = ['main', 'purchase', 'cook', 'serve', 'amount'];

// When a menu has more than one dish of a kind, each gets this share of a full portion.
export const share = (n) => (n <= 1 ? 1 : n === 2 ? 0.85 : n === 3 ? 0.75 : 0.65);

const pos = (x) => (Number(x) > 0 ? Number(x) : null);
const round = (x, d = 6) => Math.round(x * 10 ** d) / 10 ** d;

function scaleIng(ing, f) {
  const o = { ...ing };
  if (o.qty != null && o.qty !== '') o.qty = round(Number(o.qty) * f);
  if (o.qtyMax != null) o.qtyMax = round(o.qtyMax * f);
  if (o.plus?.qty != null) o.plus = { ...o.plus, qty: round(o.plus.qty * f) };
  if (o.special?.qty != null) o.special = { ...o.special, qty: round(o.special.qty * f) };
  return o;
}

// A recipe still written "per batch" (old data, or a fresh import) becomes "per kg" of its weighed
// ingredient, or "per piece" where one piece = the old batch. Already-staged recipes pass through.
export function normalizeRecipe(r) {
  if (!r) return r;
  const ings = r.ingredients || [];
  if (r.measure && ings.every((i) => i.stage)) return { ...r, legacyBase: null };
  if (!r.measure && ings.length && ings.every((i) => i.stage)) return { ...r, measure: 'kg', legacyBase: null };
  const w = weighIng(r);
  const base = w ? w.kg : 1;
  const out = ings.map((i, n) => (w && n === w.index
    ? { item: i.item, ...(i.special ? { special: i.special } : {}), qty: 1, unit: null, stage: 'main' }
    : { ...scaleIng(i, 1 / base), stage: 'amount' }));
  return {
    ...r, measure: r.measure || (w ? 'kg' : 'pcs'), ingredients: out, legacyBase: base,
    mainLabel: r.mainLabel || (w ? w.ing.item : 'batch'),
  };
}

export const sizes = (r) => ({ purchase: pos(r?.purchaseSize), cook: pos(r?.cookSize), serve: pos(r?.serveSize) });
export const unitWord = (r) => MEASURES[r?.measure || 'kg'].word;
export const stageLabel = (r, st) => ({ purchase: r.purchaseLabel || 'purchase unit', cook: r.cookLabel || 'cook pan', serve: r.serveLabel || 'serve pan' }[st]);

export function plural(label, n) {
  if (!label) return '';
  if (Math.abs(n - 1) < 1e-9) return label;
  const m = label.match(/^([^(]*?)(\s*\(.*\))?$/);
  const head = m[1], tail = m[2] || '';
  return (/(s|sh|ch|x)$/.test(head) ? head : head + 's') + tail;
}
// "15 × 5 kg box", "37 sheet pans": a label that starts with a size, or a piece name, reads better with ×.
export const countLabel = (n, label) => (!label ? tidy(n) : /^[\d½¼¾⅓⅔]/.test(label) || / of /.test(label) ? `${tidy(n)} × ${label}` : `${tidy(n)} ${plural(label, n)}`);
export const tidy = (n, d = 2) => (n == null || !isFinite(n) ? '' : (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('en-CA'));
export const qtyText = (r, amount) => `${tidy(amount)}${r?.measure === 'pcs' ? '' : ' ' + unitWord(r)}`;

// Counts for an amount of the main ingredient. Whole units are rounded up; exact is kept for scaling.
export function planFor(r, amount) {
  const s = sizes(r);
  const A = Math.max(0, Number(amount) || 0);
  const counts = {};
  for (const k of ['purchase', 'cook', 'serve']) counts[k] = s[k] ? { exact: A / s[k], whole: Math.ceil(A / s[k] - 1e-6) } : null;
  return { amount: A, buy: counts.purchase ? counts.purchase.whole * s.purchase : A, counts, sizes: s };
}

// How much of each ingredient line an amount needs. `mult` is what the line's own qty is multiplied by;
// null when its stage has no size set on the recipe.
export function planLines(r, amount, allergy = false) {
  const p = planFor(r, amount);
  const ings = versionIngredients(r.ingredients, allergy);
  const mains = ings.filter((i) => i.stage === 'main');
  const parts = mains.reduce((t, i) => t + (Number(i.qty) || 0), 0) || mains.length || 1;
  return ings.map((ing) => {
    const st = ing.stage || 'amount';
    if (st === 'main') {
      const sh = (Number(ing.qty) || (mains.length ? 1 : 0)) / parts;
      return { ing, stage: st, share: sh, need: p.amount * sh, buy: p.buy * sh, line: { item: ing.item, qty: p.buy * sh, unit: MEASURES[r.measure || 'kg'].unit } };
    }
    if (st === 'amount') return { ing, stage: st, mult: p.amount };
    const size = p.sizes[st];
    return { ing, stage: st, mult: size ? p.amount / size : null };
  });
}

export function missingSizes(r) {
  const s = sizes(r);
  return [...new Set((r.ingredients || []).map((i) => i.stage).filter((st) => ['purchase', 'cook', 'serve'].includes(st) && !s[st]))];
}

export function planSummary(r, amount) {
  const p = planFor(r, amount);
  const parts = [r.measure === 'pcs' ? countLabel(p.amount, r.mainLabel || 'piece') : `${qtyText(r, p.amount)}${r.mainLabel ? ' ' + r.mainLabel : ''}`];
  for (const k of ['purchase', 'cook', 'serve']) {
    const c = p.counts[k];
    if (!c) continue;
    const off = Math.abs(c.whole - c.exact) > 0.05;
    if (r.measure === 'pcs' && p.sizes[k] === 1 && k === 'serve' && !off) continue;
    parts.push(`${countLabel(c.whole, stageLabel(r, k))}${off ? ` (${tidy(c.exact, 1)})` : ''}`);
  }
  return parts.join(' · ');
}

// Amount for a number of people, and people for an amount, given this dish's share of the menu.
export const amountForPeople = (r, people, sh = 1) => (pos(r?.perPerson) ? people * r.perPerson * sh : null);
export const peopleForAmount = (r, amount, sh = 1) => (pos(r?.perPerson) ? amount / (r.perPerson * sh) : null);

// The amount an event dish plans for. Auto: guests × per person × share on the regular table;
// one serve pan on the allergy table. Old dishes counted in batches convert through legacyBase.
export function dishAmount(d, r, guests, sameKind) {
  if (!r) return 0;
  if (d.amount != null && d.qtyMode !== 'auto') return Number(d.amount) || 0;
  if (d.qtyMode && d.qtyMode !== 'auto' && d.amount == null && Number(d.batches) > 0 && r.legacyBase) return d.batches * r.legacyBase;
  if (d.table === 'allergy') return pos(r.serveSize) || pos(r.cookSize) || (pos(r.perPerson) ? r.perPerson * 10 : 0);
  return amountForPeople(r, Number(guests) || 0, share(sameKind)) || 0;
}
