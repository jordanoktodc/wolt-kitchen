// PDF and Share (WhatsApp, Messages, Mail… through the phone's share sheet) for a recipe.
import { useState } from 'react';
import { recipeContent, recipeText, recipePdf, pdfFile, downloadBlob, safeName } from './recipeShare.js';

export function RecipeShareBar({ recipe, amount, allergy, setMsg }) {
  const [busy, setBusy] = useState(null);
  const [sheet, setSheet] = useState(null);     // share options when the phone can't share the file directly
  const content = () => recipeContent(recipe, { amount, allergy });
  const build = async () => { const c = content(); const blob = await recipePdf(c); return { c, blob, file: pdfFile(blob, c), text: recipeText(c) }; };

  const onPdf = async () => {
    setBusy('pdf');
    try { const { c, blob } = await build(); downloadBlob(blob, `${safeName(c.title)}.pdf`); }
    catch (e) { console.error(e); setMsg('Could not make the PDF: ' + e.message); }
    setBusy(null);
  };
  const onShare = async () => {
    setBusy('share');
    let built = null;
    try {
      built = await build();
      if (navigator.canShare?.({ files: [built.file] })) { await navigator.share({ files: [built.file], title: built.c.title }); setBusy(null); return; }
      setSheet(built);
    } catch (e) {
      if (e.name !== 'AbortError') { if (built) setSheet(built); else setMsg('Could not share: ' + e.message); }
    }
    setBusy(null);
  };

  return <>
    <div className="share-bar" role="group" aria-label="Share this recipe">
      <button type="button" className="icon-btn" onClick={onPdf} disabled={!!busy} title="Download PDF" aria-label="Download PDF"><i className={busy === 'pdf' ? 'ti ti-loader-2 spin' : 'ti ti-file-type-pdf'} /></button>
      <button type="button" className="icon-btn" onClick={onShare} disabled={!!busy} title="Share (WhatsApp, Messages…)" aria-label="Share"><i className={busy === 'share' ? 'ti ti-loader-2 spin' : 'ti ti-share'} /></button>
    </div>
    {sheet && <ShareSheet built={sheet} close={() => setSheet(null)} setMsg={setMsg} />}
  </>;
}

function ShareSheet({ built, close, setMsg }) {
  const { c, blob, file, text } = built;
  const canFile = !!navigator.canShare?.({ files: [file] });
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('Recipe copied: paste it into any message'); close(); }
    catch { setMsg('Could not copy on this device'); }
  };
  return <div className="modal-overlay" onClick={close}>
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="sh-title" onClick={(e) => e.stopPropagation()}>
      <div className="modal-header"><b id="sh-title">Share {c.title}</b><button type="button" className="x" aria-label="Close" onClick={close}>×</button></div>
      <div className="modal-body share-options">
        {canFile && <button type="button" className="btn primary" onClick={async () => { try { await navigator.share({ files: [file], title: c.title }); close(); } catch (e) { if (e.name !== 'AbortError') setMsg('Could not share: ' + e.message); } }}><i className="ti ti-share" />Share the PDF…</button>}
        <a className="btn" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noreferrer"><i className="ti ti-brand-whatsapp" />WhatsApp message</a>
        <a className="btn" href={'sms:?&body=' + encodeURIComponent(text)}><i className="ti ti-message" />Text message</a>
        <button type="button" className="btn" onClick={copy}><i className="ti ti-copy" />Copy the recipe text</button>
        <button type="button" className="btn" onClick={() => { downloadBlob(blob, `${safeName(c.title)}.pdf`); close(); }}><i className="ti ti-download" />Download the PDF</button>
        <p className="muted hint">WhatsApp and text messages get the recipe as text. To send the PDF itself, download it and attach it, or use Share on a phone.</p>
      </div>
    </div>
  </div>;
}
