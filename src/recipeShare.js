// Recipe PDF (real text, not a picture), plain-text version for messages, and sharing helpers.
import { fmtIng, allergyCheck } from './units.js';
import { planLines, planSummary, peopleForAmount, stageLabel, unitWord, qtyText, tidy, MEASURES } from './plan.js';

const BLUE = [31, 95, 168], SAFFRON = [242, 178, 51], INK = [26, 29, 34], MUTED = [96, 104, 115], LINE = [214, 220, 228];
const TAGS = [['gf', 'Gluten free'], ['df', 'Dairy free'], ['garlicFree', 'Garlic free'], ['containsNuts', 'Contains nuts']];
const STAGE_ORDER = ['main', 'purchase', 'cook', 'serve', 'amount'];

export const safeName = (s) => (s || 'recipe').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, ' ');

function stageTitle(r, st) {
  if (st === 'main') return 'Main ingredient';
  if (st === 'amount') return r.measure === 'pcs' ? `Per ${r.mainLabel || 'piece'}` : `Per ${unitWord(r)}${r.mainLabel ? ' of ' + r.mainLabel : ''}`;
  const size = r[st + 'Size'], lab = stageLabel(r, st);
  return `Per ${lab}${size && !/^[\d½¼¾⅓⅔]/.test(lab) ? ` (${tidy(size)}${r.measure === 'pcs' ? '' : ' ' + unitWord(r)})` : ''}`;
}

// Everything the PDF and the message share: the plan, grouped ingredient lines, notes and method.
export function recipeContent(r, { amount, allergy = false }) {
  const lines = planLines(r, amount, allergy);
  const groups = STAGE_ORDER.map((st) => {
    const ls = lines.filter((l) => l.stage === st);
    if (!ls.length) return null;
    return {
      title: stageTitle(r, st),
      rows: ls.map((l) => {
        if (st === 'main') return { each: ls.length > 1 ? `${Math.round(l.share * 100)}%` : '', item: l.ing.item, total: qtyText(r, l.need) + (l.buy - l.need > 0.005 ? ` (buy ${qtyText(r, l.buy)})` : '') };
        return { each: fmtIng(l.ing, 1), item: l.ing.item + (l.ing.swappedFrom ? ` (instead of ${l.ing.swappedFrom})` : ''), total: l.mult == null ? '' : fmtIng(l.ing, l.mult) };
      }),
    };
  }).filter(Boolean);
  const people = r.perPerson ? Math.round(peopleForAmount(r, amount)) : null;
  const tags = TAGS.filter(([k]) => (allergy ? k !== 'containsNuts' || r.tags?.containsNuts : r.tags?.[k])).map(([, l]) => l);
  return {
    title: r.name + (allergy ? ' (allergy table version)' : ''),
    category: r.category,
    tags: allergy ? ['Gluten free', 'Dairy free', 'Garlic free', ...(r.tags?.containsNuts ? ['Contains nuts'] : [])] : tags,
    plan: planSummary(r, amount) + (people ? ` · feeds about ${people}` : ''),
    ratios: [
      r.perPerson && `${tidy(r.perPerson, 3)} ${r.measure === 'pcs' ? (r.mainLabel || 'pieces') : unitWord(r)} per person`,
      r.purchaseSize && `Bought as ${/^[\d½¼¾⅓⅔]/.test(r.purchaseLabel || '') ? r.purchaseLabel : `${tidy(r.purchaseSize)} ${MEASURES[r.measure || 'kg'].word} ${r.purchaseLabel || 'units'}`}`,
      r.cookSize && `${tidy(r.cookSize)} ${unitWord(r)} per ${stageLabel(r, 'cook')}`,
      r.serveSize && `${tidy(r.serveSize)} ${unitWord(r)} per ${stageLabel(r, 'serve')}`,
    ].filter(Boolean),
    groups,
    changes: allergy ? allergyCheck(r).changes : [],
    oven: [r.ovenProgram, r.ovenMinutes ? `${r.ovenMinutes} min` : ''].filter(Boolean).join(' · '),
    notes: r.notes || '',
    method: (r.text || '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/\n\n(?=\S)/g, '\n').trim(),
  };
}

export function recipeText(c, { withMethod = false } = {}) {
  const out = [`*${c.title}*`];
  if (c.tags.length) out.push(c.tags.join(' · '));
  out.push('', `For: ${c.plan}`);
  for (const g of c.groups) {
    out.push('', `_${g.title}_`);
    for (const row of g.rows) out.push(`• ${row.total || row.each || ''} ${row.item}`.replace(/\s+/g, ' ').trim());
  }
  if (c.changes.length) out.push('', '_Allergy table changes_', ...c.changes.map((t) => `• ${t}`));
  if (c.oven) out.push('', `Oven: ${c.oven}`);
  if (c.notes) out.push('', `Notes: ${c.notes}`);
  if (withMethod && c.method) out.push('', '_Method (original recipe)_', c.method);
  out.push('', '— WOLT Kitchen');
  return out.join('\n');
}

let logoData = null;
async function logo() {
  if (logoData !== null) return logoData;
  try {
    const blob = await (await fetch('/icon-192.png')).blob();
    logoData = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(''); fr.readAsDataURL(blob); });
  } catch { logoData = ''; }
  return logoData;
}

// jsPDF's built-in fonts only cover Latin-1, so spell out the kitchen fractions and arrows.
const latin = (s) => String(s ?? '')
  .replace(/(\d)?([⅛⅓⅔])/g, (m, d, f) => (d ? d + ' ' : '') + { '⅛': '1/8', '⅓': '1/3', '⅔': '2/3' }[f])
  .replace(/[–—]/g, '-').replace(/→/g, '->').replace(/[›»]/g, '>').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/•/g, '-').replace(/×/g, 'x')
  .replace(/[^\t\n\r\x20-\x7e\xa0-\xff]/g, '');

export async function recipePdf(c) {
  const { jsPDF } = await import('jspdf');   // loaded only when someone makes a PDF
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 48, CW = W - 2 * M;
  let y = M;
  const img = await logo();
  const footer = () => {
    const n = pdf.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      pdf.setPage(i);
      pdf.setDrawColor(...LINE); pdf.line(M, H - 40, W - M, H - 40);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(...MUTED);
      pdf.text(`WOLT Kitchen · ${new Date().toLocaleDateString('en-CA', { timeZone: 'America/Edmonton', year: 'numeric', month: 'short', day: 'numeric' })}`, M, H - 28);
      pdf.text(`Page ${i} of ${n}`, W - M, H - 28, { align: 'right' });
    }
  };
  const need = (h) => { if (y + h > H - 56) { pdf.addPage(); y = M; } };
  const text = (s, { size = 10, bold = false, color = INK, indent = 0, width = CW - indent, gap = 1.35 } = {}) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(size); pdf.setTextColor(...color);
    for (const line of pdf.splitTextToSize(latin(s), width)) { need(size * gap); pdf.text(line, M + indent, y + size); y += size * gap; }
  };
  const heading = (s) => { y += 10; need(30); pdf.setFillColor(...SAFFRON); pdf.rect(M, y + 2, 3, 12, 'F'); text(s.toUpperCase(), { size: 9.5, bold: true, color: BLUE, indent: 9 }); y += 3; };

  // Header
  if (img) pdf.addImage(img, 'PNG', M, y, 34, 34);
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  pdf.text('WOLT KITCHEN · RECIPE', M + (img ? 44 : 0), y + 11);
  pdf.setFontSize(19); pdf.setTextColor(...INK);
  const titleLines = pdf.splitTextToSize(latin(c.title), CW - (img ? 44 : 0));
  titleLines.forEach((l, i) => pdf.text(l, M + (img ? 44 : 0), y + 31 + i * 22));
  y += Math.max(40, 22 + titleLines.length * 22) + 6;
  pdf.setFillColor(...BLUE); pdf.rect(M, y, CW, 3, 'F'); pdf.setFillColor(...SAFFRON); pdf.rect(M, y + 3, CW, 1.5, 'F'); y += 14;
  text([c.category, ...c.tags].filter(Boolean).join('  ·  '), { size: 10, bold: true, color: BLUE });
  y += 4;

  // Plan box
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5);
  const planLinesTxt = pdf.splitTextToSize(latin('Planned for: ' + c.plan), CW - 20);
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
  const ratioTxt = c.ratios.length ? pdf.splitTextToSize(latin(c.ratios.join('  ·  ')), CW - 20) : [];
  const boxH = 14 + planLinesTxt.length * 14 + ratioTxt.length * 12 + 4;
  need(boxH);
  pdf.setFillColor(232, 240, 250); pdf.roundedRect(M, y, CW, boxH, 6, 6, 'F');
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10.5); pdf.setTextColor(...INK);
  planLinesTxt.forEach((l, i) => pdf.text(l, M + 10, y + 18 + i * 14));
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.setTextColor(...MUTED);
  ratioTxt.forEach((l, i) => pdf.text(l, M + 10, y + 18 + planLinesTxt.length * 14 + i * 12));
  y += boxH + 6;

  // Ingredients
  const cEach = 78, cTot = 120, cItem = CW - cEach - cTot - 12;
  for (const g of c.groups) {
    heading(g.title);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7.5); pdf.setTextColor(...MUTED);
    need(14); pdf.text('EACH', M, y + 8); pdf.text('INGREDIENT', M + cEach, y + 8); pdf.text('THIS PLAN', W - M, y + 8, { align: 'right' }); y += 13;
    for (const row of g.rows) {
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10);
      const itemLines = pdf.splitTextToSize(latin(row.item), cItem);
      const h = itemLines.length * 13 + 5;
      need(h);
      pdf.setTextColor(...MUTED); pdf.text(latin(row.each || ''), M, y + 10);
      pdf.setTextColor(...INK); itemLines.forEach((l, i) => pdf.text(l, M + cEach, y + 10 + i * 13));
      pdf.setFont('helvetica', 'bold'); pdf.text(pdf.splitTextToSize(latin(row.total || ''), cTot), W - M, y + 10, { align: 'right' });
      y += h; pdf.setDrawColor(...LINE); pdf.line(M, y - 2, W - M, y - 2);
    }
  }
  if (c.changes.length) { heading('Allergy table changes'); c.changes.forEach((t) => text('- ' + t, { indent: 6 })); }
  if (c.oven) { heading('Oven'); text(c.oven); }
  if (c.notes) { heading('Kitchen notes'); text(c.notes); }
  if (c.method) { heading('Method (original recipe)'); text(c.method, { size: 9.5, gap: 1.4 }); }
  footer();
  return pdf.output('blob');
}

export function pdfFile(blob, c) { return new File([blob], `${safeName(c.title)}.pdf`, { type: 'application/pdf' }); }

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
