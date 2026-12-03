// PDF, Share (WhatsApp, Messages, Mail… through the phone's share sheet) and Email for a recipe.
import { useState, useEffect } from 'react';
import { supabase, loadProfiles } from './lib/db.js';
import { recipeContent, recipeText, recipePdf, pdfFile, downloadBlob, blobToBase64, recipeEmailHtml, safeName } from './recipeShare.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RecipeShareBar({ recipe, amount, allergy, profile, setMsg }) {
  const [busy, setBusy] = useState(null);
  const [sheet, setSheet] = useState(null);     // share options when the phone can't share the file directly
  const [mail, setMail] = useState(false);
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
      <button type="button" className="icon-btn" onClick={() => setMail(true)} disabled={!!busy} title="Email the recipe" aria-label="Email the recipe"><i className="ti ti-send" /></button>
    </div>
    {sheet && <ShareSheet built={sheet} close={() => setSheet(null)} setMsg={setMsg} />}
    {mail && <EmailDialog build={build} profile={profile} close={() => setMail(false)} />}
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

function EmailDialog({ build, profile, close }) {
  const [people, setPeople] = useState(null);
  const [picked, setPicked] = useState([]);
  const [extra, setExtra] = useState([]);
  const [typed, setTyped] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState({ sending: false, done: null, error: null });
  useEffect(() => { loadProfiles().then((ps) => setPeople(ps.filter((p) => p.email)), () => setPeople([])); }, []);
  const toggle = (e) => setPicked((l) => (l.includes(e) ? l.filter((x) => x !== e) : [...l, e]));
  const addTyped = () => {
    const list = typed.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean);
    const bad = list.filter((t) => !EMAIL_RE.test(t));
    if (bad.length) { setState((s) => ({ ...s, error: `Check this address: ${bad.join(', ')}` })); return; }
    setExtra((l) => [...new Set([...l, ...list])]); setTyped(''); setState((s) => ({ ...s, error: null }));
  };
  const to = [...new Set([...picked, ...extra])];
  const send = async () => {
    setState({ sending: true, done: null, error: null });
    try {
      const { c, blob } = await build();
      const { data, error } = await supabase.functions.invoke('send-email', { body: {
        to, subject: `Recipe: ${c.title}`,
        html: recipeEmailHtml(c, { senderName: profile?.full_name, message: note.trim() }),
        attachments: [{ filename: `${safeName(c.title)}.pdf`, content: await blobToBase64(blob) }],
      } });
      if (error) { let m = error.message; try { const b = await error.context?.json?.(); if (b?.error) m = typeof b.error === 'string' ? b.error : JSON.stringify(b.error); } catch { /* keep */ } throw new Error(m); }
      if (data?.error) throw new Error(typeof data.error === 'string' ? data.error : JSON.stringify(data.error));
      setState({ sending: false, done: to, error: null });
    } catch (e) { setState({ sending: false, done: null, error: e.message }); }
  };
  return <div className="modal-overlay" onClick={close}>
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="em-title" onClick={(e) => e.stopPropagation()}>
      <div className="modal-header"><b id="em-title">Email this recipe</b><button type="button" className="x" aria-label="Close" onClick={close}>×</button></div>
      {state.done ? <div className="modal-body">
        <p className="ok-line"><i className="ti ti-check" /> Sent to {state.done.length} {state.done.length === 1 ? 'person' : 'people'}</p>
        <p className="muted hint">{state.done.join(', ')}</p>
      </div> : <div className="modal-body">
        <p className="muted hint">The recipe goes as an email with the PDF attached. Replies come back to you.</p>
        {people && !people.length && <p className="muted hint">Type an address below.</p>}
        <ul className="pick-list">{(people || []).map((p) => <li key={p.id}><label><input type="checkbox" checked={picked.includes(p.email)} onChange={() => toggle(p.email)} /><span><b>{p.full_name || p.email}</b><small>{p.email}</small></span></label></li>)}</ul>
        {!!extra.length && <ul className="pick-list">{extra.map((e) => <li key={e}><span className="pick-extra">{e}</span><button type="button" className="x" aria-label={'Remove ' + e} onClick={() => setExtra((l) => l.filter((x) => x !== e))}>×</button></li>)}</ul>}
        <div className="add-email"><input id="em-add" type="email" inputMode="email" placeholder="Add an email address" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTyped(); } }} /><button type="button" className="btn small" onClick={addTyped} disabled={!typed.trim()}>Add</button></div>
        <label className="fact wide"><span>Message (optional)</span><textarea id="em-note" rows="2" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Here’s the recipe you asked for!" /></label>
        {state.error && <p className="notice">{state.error}</p>}
      </div>}
      <div className="modal-footer">
        {state.done ? <button type="button" className="btn primary" onClick={close}>Done</button>
          : <><button type="button" className="btn ghost" onClick={close}>Cancel</button><button type="button" className="btn primary" disabled={!to.length || state.sending} onClick={send}>{state.sending ? 'Sending…' : `Send to ${to.length || ''} ${to.length === 1 ? 'person' : 'people'}`.replace('  ', ' ')}</button></>}
      </div>
    </div>
  </div>;
}
