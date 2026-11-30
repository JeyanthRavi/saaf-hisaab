import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronDown, LoaderCircle, Mic, Plus, RefreshCw, Square, X } from 'lucide-react';
import { households, type Role } from './domain';
import { useRecorder } from './useRecorder';
import './speech-input.css';

interface SpeechInputProps {
  text: string;
  onTextChange: (text: string) => void;
  onReview: () => void;
  householdId: string;
  onHouseholdChange: (id: string) => void;
  role: Role;
}

const examples = [
  { label: 'Extra work', text: 'I cooked dinner for six guests today. Proposed extra pay is 400 rupees.' },
  { label: 'An advance', text: 'I received an advance of 500 rupees today.' },
  { label: 'A day off', text: 'The family asked me not to come today. Please record this as household leave.' },
];

export function SpeechInput({ text, onTextChange, onReview, householdId, onHouseholdChange, role }: SpeechInputProps) {
  const recorder = useRecorder();
  const [language, setLanguage] = useState('en');
  const [transcribed, setTranscribed] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const currentText = useRef(text);
  const currentCancel = useRef(recorder.cancel);
  currentText.current = text;
  currentCancel.current = recorder.cancel;

  useEffect(() => {
    currentCancel.current();
    setTranscribed(false);
  }, [householdId, role]);

  const busy = recorder.status !== 'idle';
  const recording = recorder.status === 'recording';
  const transcribing = recorder.status === 'transcribing';
  const requesting = recorder.status === 'requesting';
  const ready = recorder.service?.ready === true;
  const provider = recorder.service?.provider === 'wispr' ? 'Wispr API' : 'Local speech on this Mac';
  const elapsed = `${Math.floor(recorder.seconds / 60)}:${String(recorder.seconds % 60).padStart(2, '0')}`;
  const level = Math.max(0, Math.min(1, recorder.level));

  async function record() {
    setTranscribed(false);
    await recorder.start(transcript => {
      const previous = currentText.current.trim();
      const next = previous ? `${previous}\n${transcript.trim()}` : transcript.trim();
      currentText.current = next;
      onTextChange(next);
      setTranscribed(true);
      textarea.current?.focus();
    }, language);
  }

  return <section className={`voice-card speech-input ${recording ? 'is-recording' : ''}`} aria-label="Record a work update">
    <div className="voice-card-heading">
      <span className="voice-orbit"><Mic size={25} /></span>
      <div><span className="eyebrow">SAY IT. CHECK IT. RECORD IT.</span><h2>What would you like to record?</h2></div>
    </div>
    <div className="composer-line">
      <label className="home-select-label">For <select aria-label="Household for update" value={householdId} disabled={busy} onChange={event => onHouseholdChange(event.target.value)}>{households.map(home => <option key={home.id} value={home.id}>{home.name}</option>)}</select></label>
      <span>Recording as {role === 'worker' ? 'Meena' : 'household'}</span>
    </div>

    <div className="record-panel">
      <div className="record-controls">
        <button className={`button record-button ${recording ? 'stop-button' : ''}`} disabled={!recorder.supported || (!recording && (!ready || busy))} onClick={() => recording ? recorder.stop() : void record()}>
          {requesting || transcribing ? <LoaderCircle className="record-spinner" size={20} /> : recording ? <Square size={18} fill="currentColor" /> : <Mic size={21} />}
          {recording ? 'Stop & transcribe' : requesting ? 'Opening microphone…' : transcribing ? 'Transcribing…' : 'Record update'}
        </button>
        <label className="record-language">Language <span><select aria-label="Recording language" value={language} disabled={busy} onChange={event => setLanguage(event.target.value)}><option value="en">English</option><option value="hi">Hindi</option><option value="ta">Tamil</option></select><ChevronDown size={13} /></span></label>
        {busy && <button className="record-cancel" onClick={recorder.cancel}><X size={16} /> Cancel</button>}
      </div>
      <div className="record-status" role="status" aria-live="polite">
        {recording ? <><span className="recording-dot" /><strong>Recording · {elapsed}</strong><span className="audio-level" aria-hidden="true">{[0.45, 0.8, 0.6, 1, 0.7, 0.9, 0.5].map((multiplier, index) => <i key={index} style={{ height: `${5 + level * 28 * multiplier}px` }} />)}</span><span>Speak naturally. Stop when you’re done.</span></> : requesting ? <span>Your browser may ask to use your microphone.</span> : transcribing ? <span>Turning your recording into text. Nothing is saved to the ledger.</span> : transcribed ? <><Check size={15} /><strong>Transcript added below.</strong><span>Check the words, then review your update.</span></> : <span>Tell us what happened. Your words will appear below after you stop.</span>}
      </div>
      <div className="speech-provider"><span className={`provider-dot ${ready ? 'ready' : ''}`} /><span>{recorder.service ? provider : 'Checking speech connection…'}</span>{recorder.service?.model && <span className="provider-model">{recorder.service.model}</span>}</div>
      {!recorder.supported && <p className="record-help">Recording is unavailable in this browser. Open the app in a recent Chrome or Edge browser, use the installed Wispr Flow app, or type below.</p>}
      {recorder.service && !ready && <div className="speech-connection"><p>{recorder.service.message}</p><button className="record-refresh" disabled={busy} onClick={() => void recorder.refresh()}><RefreshCw size={14} /> Check connection</button></div>}
      {recorder.error && <div className="record-error" role="alert"><strong>We couldn’t finish that recording.</strong><p>{recorder.error}</p>{recorder.audioUrl && <div className="record-recovery"><audio controls src={recorder.audioUrl} aria-label="Listen to your recorded update" /><button className="button cream" disabled={busy} onClick={() => void recorder.retry()}><RefreshCw size={15} /> Retry transcription</button></div>}</div>}
    </div>

    <label className="transcript-label" htmlFor="voice-update">Your words <span>Review or edit before continuing</span></label>
    <textarea ref={textarea} id="voice-update" aria-label="What would you like to record?" maxLength={2000} value={text} disabled={transcribing} onChange={event => { currentText.current = event.target.value; onTextChange(event.target.value); setTranscribed(false); }} placeholder="For example: I cooked dinner for six guests today. Proposed extra pay is 400 rupees." />
    {text.length > 2000 && <p className="record-help" role="alert">This recording is longer than one update. Shorten the text to 2,000 characters or split it into separate entries.</p>}
    <div className="composer-bottom"><p>Nothing enters your record until you review and save.<br /><span>Extra pay stays a proposal until both sides agree.</span></p><button className="button cream" disabled={busy || text.length > 2000} onClick={onReview}>Review my update <ArrowRight size={17} /></button></div>
    <div className="composer-extras"><div className="example-buttons"><span>TRY AN EXAMPLE</span>{examples.map(example => <button key={example.label} disabled={busy} onClick={() => { onTextChange(example.text); currentText.current = example.text; setTranscribed(false); textarea.current?.focus(); }}>{example.label} <Plus size={11} /></button>)}</div></div>
    <details className="native-flow-details"><summary>Prefer the Wispr Flow app?</summary><div><p>Keep Flow running, place your cursor in the text field, and use your configured Flow shortcut. It types your dictation here; then choose “Review my update”.</p><button className="native-flow-focus" disabled={busy} onClick={() => textarea.current?.focus()}>Focus the field for Flow <ArrowRight size={14} /></button><p className="flow-billing-note">A Flow Pro subscription covers the Flow app. In-app Wispr API transcription needs a separately configured API connection. The provider shown above tells you which service this recording button uses.</p></div></details>
  </section>;
}
