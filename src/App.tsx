import { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, BookOpen, Check, CheckCheck, ChevronDown, CircleHelp, Clock3, Download, FileText, HeartHandshake, Home, LayoutDashboard, Mic, Plus, Printer, ShieldCheck, Sparkles, Wallet, X } from 'lucide-react';
import { households, parseUpdate, summarize, createEntry, respondToEntry, formatMoney, type Draft, type Entry, type Household, type Kind, type Role } from './domain';
import { loadEntries, saveEntries } from './storage';
import { SpeechInput } from './SpeechInput';
import './styles.css';

type View = 'overview' | 'homes' | 'statement' | 'guide';
const kinds: Record<Kind, string> = { extra: 'Extra work', advance: 'Advance', payment: 'Payment', leave: 'Leave', scope: 'Work agreement' };
const icons = { extra: Sparkles, advance: ArrowUpRight, payment: ArrowDownLeft, leave: Clock3, scope: HeartHandshake };
const today = () => new Date().toLocaleDateString('en-CA');
const prettyDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const monthName = (month: string) => new Date(`${month}-01T12:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span><span>saaf hisaab<span className="brand-caption">WORK. WORD. TRUST.</span></span></div>;
}

function StatusBadge({ status }: { status: Entry['status'] }) {
  return <span className={`status-badge ${status}`}>{status === 'confirmed' ? <CheckCheck size={12} /> : status === 'pending' ? <Clock3 size={12} /> : <CircleHelp size={12} />}{status === 'confirmed' ? 'Both sides agree' : status === 'pending' ? 'Awaiting agreement' : 'Needs a conversation'}</span>;
}

function HomeAvatar({ home, small = false }: { home: Household; small?: boolean }) {
  return <span className={`home-avatar ${small ? 'small' : ''}`} style={{ background: home.color }}>{home.initials}</span>;
}

function BalanceRows({ home, entries, month }: { home: Household; entries: Entry[]; month: string }) {
  const s = summarize(home, entries, month);
  return <div className="balance-rows">
    <div><span>Monthly agreement</span><strong>{formatMoney(s.base)}</strong></div>
    <div><span>Confirmed extra work</span><strong>+ {formatMoney(s.extras)}</strong></div>
    <div><span>Advances already received</span><strong>− {formatMoney(s.advances)}</strong></div>
    <div><span>Payments already received</span><strong>− {formatMoney(s.payments)}</strong></div>
    <div className="balance-total"><span>{s.due < 0 ? 'Credit for this household' : 'Remaining to receive'}</span><strong>{formatMoney(Math.abs(s.due))}</strong></div>
    <p className="fine-print">This uses the full monthly agreement, not an amount earned so far. Only entries both sides confirm affect it. Leave does not automatically reduce pay.</p>
  </div>;
}

function Activity({ entries, role, onRespond }: { entries: Entry[]; role: Role; onRespond: (entry: Entry, status: 'confirmed' | 'disputed', note?: string) => void }) {
  const [disputing, setDisputing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  if (!entries.length) return <div className="empty-state"><BookOpen size={30} /><h3>A fresh page for this home.</h3><p>Add your first update. Small details are easier to remember together.</p></div>;
  return <div className="activity-list">{entries.map(entry => {
    const Icon = icons[entry.kind];
    const canRespond = role !== entry.createdBy && entry.status === 'pending';
    return <article className="activity-item" key={entry.id}>
      <span className={`event-icon ${entry.kind}`}><Icon size={18} /></span>
      <div className="activity-content">
        <div className="event-heading"><strong>{kinds[entry.kind]}</strong><span>{prettyDate(entry.date)}</span></div>
        <p>{entry.description}</p>
        <div className="event-meta"><StatusBadge status={entry.status} /><span>Recorded by {entry.createdBy === 'worker' ? 'Meena' : 'household'}</span></div>
        {entry.response && <p className="response-note">Response: {entry.response}</p>}
        {entry.transcript && <details className="source-note"><summary>Original words</summary><blockquote>“{entry.transcript}”</blockquote></details>}
        {canRespond && <div className="acknowledgment">
          <span>Does this match what happened?</span>
          <div className="ack-actions"><button className="button small primary" onClick={() => onRespond(entry, 'confirmed')}><Check size={14} /> Yes, confirm</button><button className="button small quiet" onClick={() => { setDisputing(entry.id); setNote(''); }}>Something differs</button></div>
        </div>}
        {entry.status === 'pending' && !canRespond && <p className="waiting-note">Waiting for the {role === 'worker' ? 'household' : 'worker'} to review. You cannot confirm your own entry.</p>}
        {canRespond && disputing === entry.id && <form className="dispute-form" onSubmit={event => { event.preventDefault(); if (note.trim()) { onRespond(entry, 'disputed', note.trim()); setDisputing(null); } }}>
          <label htmlFor={`note-${entry.id}`}>What needs checking?</label><textarea id={`note-${entry.id}`} maxLength={500} required value={note} onChange={event => setNote(event.target.value)} placeholder="For example: We agreed ₹300, not ₹400." />
          <div className="ack-actions"><button className="button small primary" type="submit">Record the difference</button><button className="button small quiet" type="button" onClick={() => setDisputing(null)}>Cancel</button></div>
        </form>}
      </div>
      {['extra', 'advance', 'payment'].includes(entry.kind) && <strong className={`event-amount ${entry.status !== 'confirmed' ? 'unconfirmed' : ''}`}>{entry.kind === 'extra' ? '+' : '−'} {formatMoney(entry.amount)}{entry.status !== 'confirmed' && <small>not in balance</small>}</strong>}
    </article>;
  })}</div>;
}

function DraftDialog({ draft, home, role, onClose, onSave, onChangeHome, error }: { draft: Draft; home: Household; role: Role; onClose: () => void; onSave: (draft: Draft) => void; onChangeHome: (id: string) => void; error: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [edited, setEdited] = useState(draft);
  const [checked, setChecked] = useState(false);
  useEffect(() => { dialog.current?.showModal(); return () => dialog.current?.close(); }, []);
  const monetary = ['extra', 'advance', 'payment'].includes(edited.kind);
  const otherHomes = households.filter(item => item.id !== home.id && draft.transcript.toLowerCase().includes(item.id));
  return <dialog ref={dialog} className="review-dialog" onCancel={onClose} aria-labelledby="review-title">
    <div className="dialog-top"><span className="eyebrow">CHECK BEFORE YOU RECORD</span><button className="icon-button" onClick={onClose} aria-label="Close preview"><X size={20} /></button></div>
    <h2 id="review-title">Your words, made clear.</h2>{error && <p className="error-message" role="alert">{error}</p>}<p className="dialog-intro">Review the details for <strong>{home.name}</strong>. Nothing changes until you save.</p>
    <form onSubmit={event => { event.preventDefault(); onSave({ ...edited, amount: monetary ? edited.amount : 0 }); }}>
      <label>Household for this entry<select aria-label="Household for this entry" value={home.id} onChange={event => { onChangeHome(event.target.value); setChecked(false); }}>{households.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {!!otherHomes.length && <div className="review-warnings" role="alert">Your words mention {otherHomes.map(item => item.name).join(' and ')}, but the selected home is {home.name}. Choose the matching household above, or close this preview and clarify your words before saving.</div>}
      <div className="form-grid"><label>Type of update<select name="kind" value={edited.kind} onChange={event => { setEdited({ ...edited, kind: event.target.value as Kind, amount: 0 }); setChecked(false); }}>{Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><label>Date<input type="date" name="date" required value={edited.date} onChange={event => { setEdited({ ...edited, date: event.target.value }); setChecked(false); }} /></label></div>
      <label>What happened?<textarea name="description" required maxLength={1000} value={edited.description} onChange={event => { setEdited({ ...edited, description: event.target.value }); setChecked(false); }} /></label>
      {monetary && <label>{edited.kind === 'extra' ? 'Proposed extra pay (₹)' : 'Amount received (₹)'}<input type="number" name="amount" min="0.01" max="1000000" step="0.01" required value={edited.amount || ''} placeholder="Enter the exact amount" onChange={event => { setEdited({ ...edited, amount: Number(event.target.value) }); setChecked(false); }} /></label>}
      {edited.kind === 'extra' && <p className="field-help">This is a proposal. It enters the balance only after the other side confirms.</p>}
      {edited.kind === 'leave' && <div className="notice soft"><ShieldCheck size={18} /><span>A leave entry does not deduct any pay. Any change must be agreed separately.</span></div>}
      {!!draft.needsReview.length && <div className="review-warnings"><strong>Please check</strong><ul>{draft.needsReview.map((message, index) => <li key={index}>{message}</li>)}</ul></div>}
      <label className="check-label"><input type="checkbox" required checked={checked} onChange={event => setChecked(event.target.checked)} /><span>I checked the type, date, details{monetary ? ', and amount' : ''}.</span></label>
      <div className="dialog-bottom"><span>Recorded as {role === 'worker' ? 'Meena' : 'household'} · awaiting agreement</span><button className="button primary" type="submit" disabled={!checked || !!otherHomes.length}>Save for review <ArrowRight size={16} /></button></div>
    </form>
  </dialog>;
}

function Guide() {
  return <section className="guide-page"><span className="eyebrow">A LITTLE CLARITY GOES A LONG WAY</span><h1>A record that listens<br />to both sides.</h1><p className="page-description">No one should have to reconstruct a month from memory.</p>
    <div className="guide-grid">{[
      ['01', 'Say what happened.', 'Choose a home and a language, then press Record update. Stop when you finish speaking. Check the transcript before creating a preview.'],
      ['02', 'Make it clear.', 'Review the date, type, description and exact amount. Extra pay is a proposal until both sides agree.'],
      ['03', 'Hear the other side.', 'Switch perspective on this device to review an entry from either side. Confirm the details or record a difference. Silence never means yes.'],
      ['04', 'Know the month’s balance.', 'The statement explains the monthly agreement, confirmed extras, advances and payments. Leave never silently deducts money.'],
    ].map(([number, title, copy]) => <article className="guide-step card" key={number}><span>{number}</span><h2>{title}</h2><p>{copy}</p></article>)}</div>
    <div className="wispr-guide card"><Mic size={26} /><div><h2>Using Wispr Flow</h2><p>Keep the installed Flow app running, place the cursor in “What would you like to record?”, and use your configured Flow dictation shortcut. Review the inserted text, then choose “Review my update”.</p><p>The recording button shows its transcription provider. Local speech runs on this Mac; Wispr API requires a separately approved developer key. Flow Pro can still dictate directly into the text field using its desktop shortcut.</p></div></div>
  </section>;
}

export default function App() {
  const [initial] = useState(loadEntries);
  const [entries, setEntries] = useState<Entry[]>(initial.entries);
  const [notice, setNotice] = useState(initial.warning || '');
  const [view, setView] = useState<View>('overview');
  const [selectedId, setSelectedId] = useState(households[0].id);
  const [role, setRole] = useState<Role>('worker');
  const [month, setMonth] = useState('2026-11');
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending'>('all');
  const home = households.find(item => item.id === selectedId) || households[0];
  const summary = summarize(home, entries, month);
  const monthEntries = entries.filter(entry => entry.householdId === home.id && entry.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date));
  const visibleEntries = monthEntries.filter(entry => filter === 'all' || entry.status === 'pending');
  const allSummaries = households.map(item => summarize(item, entries, month));
  const totalDue = allSummaries.reduce((sum, item) => sum + Math.max(item.due, 0), 0);
  const totalCredit = allSummaries.reduce((sum, item) => sum + Math.max(-item.due, 0), 0);
  const pendingCount = allSummaries.reduce((sum, item) => sum + item.pending, 0);
  const disputedCount = allSummaries.reduce((sum, item) => sum + item.disputed, 0);

  function addUpdate() {
    setView('overview');
    window.setTimeout(() => { document.getElementById('voice-update')?.focus(); document.getElementById('voice-update')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 0);
  }
  function preview() {
    setError('');
    if (!text.trim()) { setError('Say or type a short update first.'); document.getElementById('voice-update')?.focus(); return; }
    try { setDraft(parseUpdate(text, today())); } catch (caught) { setError(caught instanceof Error ? caught.message : 'Please check your update and try again.'); }
  }
  function saveDraft(value: Draft) {
    try { const entry = createEntry(home.id, value, role); const next = [entry, ...entries]; const warning = saveEntries(next); setEntries(next); setMonth(value.date.slice(0, 7)); setDraft(null); setText(''); setError(''); setNotice(warning || 'Update recorded. It will affect the balance only when both sides confirm.'); setFilter('all'); } catch (caught) { setError(caught instanceof Error ? caught.message : 'We could not save this update. Please check the details.'); }
  }
  function respond(entry: Entry, status: 'confirmed' | 'disputed', response?: string) {
    try { const next = respondToEntry(entries, entry.id, role, status, response); const warning = saveEntries(next); setEntries(next); setNotice(warning || (status === 'confirmed' ? 'Both sides agree. The statement is up to date.' : 'Difference recorded. This entry stays outside the balance.')); setError(''); } catch (caught) { setError(caught instanceof Error ? caught.message : 'This response could not be recorded.'); }
  }
  function exportRecords() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ product: 'Saaf Hisaab', exportedAt: new Date().toISOString(), month, household: home, entries: monthEntries }, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = `saaf-hisaab-${home.id}-${month}.json`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('This home’s records were exported as a JSON file.');
  }
  const nav = [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }, { id: 'homes', label: 'My households', icon: Home }, { id: 'statement', label: 'Monthly statement', icon: FileText }, { id: 'guide', label: 'How it works', icon: CircleHelp }] as const;

  return <div className="app-shell">
    <a className="skip-link" href="#main">Skip to content</a>
    <aside className="sidebar"><Brand /><div className="workspace-label">MEENA’S WORKSPACE</div><nav aria-label="Main navigation">{nav.map(item => <button key={item.id} className={view === item.id ? 'active' : ''} onClick={() => { setView(item.id); setError(''); }} aria-label={item.label} aria-current={view === item.id ? 'page' : undefined}><item.icon size={19} /><span>{item.label}</span>{item.id === 'homes' && <small>3</small>}</button>)}</nav><div className="sidebar-message"><HeartHandshake size={28} /><p>Good work deserves<br />a clear record.</p><span>Made for everyday trust.</span></div><div className="profile"><span className="profile-avatar">M</span><div><strong>Meena Devi</strong><span>Domestic worker</span></div><ShieldCheck size={17} /></div></aside>
    <div className="main-shell"><header className="topbar"><label className="perspective-switch">Viewing as <select aria-label="Viewing as" value={role} onChange={event => { setRole(event.target.value as Role); setNotice(event.target.value === 'worker' ? 'Viewing Meena’s perspective.' : 'Viewing the household’s perspective.'); }}><option value="worker">Meena · worker</option><option value="household">Household</option></select></label><button className="button primary top-add" onClick={addUpdate}><Plus size={17} /> Add an update</button></header>
      <main id="main" tabIndex={-1}>
        <div className="live-messages" aria-live="polite">{notice && <div className="toast"><Check size={16} /><span>{notice}</span><button className="icon-button" onClick={() => setNotice('')} aria-label="Dismiss notification"><X size={15} /></button></div>}{error && <div className="error-message" role="alert">{error}</div>}</div>
        {view === 'guide' ? <Guide /> : <>
          <section className="page-heading"><div><span className="eyebrow">A LITTLE LESS TO KEEP IN YOUR HEAD</span><h1>{view === 'statement' ? <>The month, made clear.</> : view === 'homes' ? <>Every home. One clear record.</> : <>Good evening, Meena<span className="greeting-spark">✳</span></>}</h1><p>{view === 'statement' ? 'Every amount has a story. Here is yours.' : 'Every bit of work, remembered.'}</p></div><label className="month-picker"><span>YOUR MONTH</span><input aria-label="Statement month" type="month" value={month} onChange={event => { if (event.target.value) setMonth(event.target.value); }} /></label></section>
          {view === 'overview' && <>
            <div className="stats-grid"><article className="stat-card card"><div className="stat-label"><span>Still to receive</span><Wallet size={18} /></div><strong>{formatMoney(Math.abs(totalDue))}</strong><p>Full-month balance · {monthName(month)}{totalCredit > 0 ? ` · ${formatMoney(totalCredit)} credit kept separate` : ''}</p></article><article className="stat-card card"><div className="stat-label"><span>Homes you look after</span><Home size={18} /></div><strong>03<span className="stat-unit">households</span></strong><p>Each agreement, in its own place</p></article><article className="stat-card card pending-stat"><div className="stat-label"><span>Waiting for agreement</span><Clock3 size={18} /></div><strong>{String(pendingCount).padStart(2, '0')}<span className="stat-unit">updates</span></strong><p>Not in your balance{disputedCount ? ` · ${disputedCount} also need a conversation` : ' yet'}</p></article></div>
            <SpeechInput text={text} onTextChange={setText} onReview={preview} householdId={home.id} onHouseholdChange={setSelectedId} role={role} />
          </>}
          <section className="households-section"><div className="section-heading"><div><h2>{view === 'statement' ? 'Choose a household' : 'Your households'}<span className="heading-count">03</span></h2>{view !== 'statement' && <p>Different homes. The same peace of mind.</p>}</div><span className="quiet-label">SELECT A HOME TO SEE ITS RECORD</span></div><div className="household-grid">{households.map(item => { const s = summarize(item, entries, month); return <button className={`household-card card ${home.id === item.id ? 'selected' : ''}`} key={item.id} onClick={() => { setSelectedId(item.id); setFilter('all'); }} aria-pressed={home.id === item.id}><div className="household-card-top"><HomeAvatar home={item} /><span className="household-select-indicator">{home.id === item.id ? <Check size={15} /> : <ArrowUpRight size={17} />}</span></div><h3>{item.name}</h3><p>{item.work}</p><div className="household-card-bottom"><span>{s.due < 0 ? 'Credit' : 'To receive'}<strong>{formatMoney(Math.abs(s.due))}</strong></span><span className={`home-pending ${s.pending || s.disputed ? '' : 'clear'}`}>{s.pending ? `${s.pending} to review` : s.disputed ? `${s.disputed} to discuss` : 'All caught up'}</span></div></button>; })}</div></section>
          {view === 'statement' ? <section className="statement card"><div className="statement-heading"><div><span className="eyebrow">MONTHLY STATEMENT · {monthName(month).toUpperCase()}</span><h2>{home.name}</h2><p>Meena Devi · {home.work}</p></div><div className="statement-actions"><button className="button secondary" onClick={exportRecords}><Download size={16} /> Export records</button><button className="button primary" onClick={() => window.print()}><Printer size={16} /> Print statement</button></div></div><BalanceRows home={home} entries={entries} month={month} /><h3 className="statement-records-title">The entries behind the numbers</h3><Activity key={`${home.id}-${month}`} entries={monthEntries} role={role} onRespond={respond} /></section> : <div className="detail-grid"><section className="activity-panel card"><div className="panel-heading"><div><span className="eyebrow">THE SHARED RECORD</span><h2>{home.name}<span className="activity-period"> · {monthName(month).split(' ')[0]}</span></h2></div><div className="segmented" aria-label="Filter updates"><button className={filter === 'all' ? 'active' : ''} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All updates</button><button className={filter === 'pending' ? 'active' : ''} aria-pressed={filter === 'pending'} onClick={() => setFilter('pending')}>To review{summary.pending > 0 && <span>{summary.pending}</span>}</button></div></div><Activity key={`${home.id}-${month}`} entries={visibleEntries} role={role} onRespond={respond} /><div className="activity-footer"><ShieldCheck size={15} /> Your original words stay with every entry.</div></section><aside className="agreement-panel"><section className="agreement-card card"><span className="eyebrow">WHAT YOU AGREED</span><div className="agreement-heading"><HomeAvatar home={home} small /><h2>{home.name}</h2></div><p>{home.work}</p><span className="schedule"><Clock3 size={14} />{home.schedule}</span><div className="agreement-pay"><strong>{formatMoney(home.monthlyPay)}</strong><span>per month</span></div><div className="agreement-note"><HeartHandshake size={17} /><p>Extra work deserves its own conversation—and its own record.</p></div></section><section className="balance-card card"><div className="section-heading"><h2>Why this balance?</h2><FileText size={17} /></div><BalanceRows home={home} entries={entries} month={month} /><button className="text-link" onClick={() => setView('statement')}>See the full statement <ArrowRight size={15} /></button></section></aside></div>}
        </>}
      </main>
    </div>
    {draft && <DraftDialog draft={draft} home={home} role={role} onClose={() => { setDraft(null); setError(''); }} onSave={saveDraft} onChangeHome={setSelectedId} error={error} />}
  </div>;
}
