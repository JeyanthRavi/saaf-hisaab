import { useEffect, useRef, useState } from 'react';
import { audioBase64, recordingToWav } from './audio';

export interface SpeechService { provider: 'local' | 'wispr'; ready: boolean; message: string; wisprConfigured: boolean; model?: string }
type Status = 'idle' | 'requesting' | 'recording' | 'transcribing';

export function useRecorder() {
  const [status, setStatus] = useState<Status>('idle');
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [service, setService] = useState<SpeechService | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const meter = useRef<AudioContext | null>(null);
  const frame = useRef<number>(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const request = useRef<AbortController | null>(null);
  const serial = useRef(0);
  const alive = useRef(true);
  const state = useRef<Status>('idle');
  const rawAudio = useRef<Blob | null>(null);
  const wav = useRef<Blob | null>(null);
  const url = useRef<string | null>(null);
  const callback = useRef<(text: string) => void>(() => undefined);
  const language = useRef('en');
  const supported = typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.MediaRecorder === 'function' && typeof window.AudioContext === 'function' && typeof window.OfflineAudioContext === 'function';

  function updateStatus(value: Status) { state.current = value; if (alive.current) setStatus(value); }
  function releaseMicrophone() {
    stream.current?.getTracks().forEach(track => track.stop()); stream.current = null;
    if (timer.current) clearInterval(timer.current); timer.current = null;
    cancelAnimationFrame(frame.current);
    if (meter.current) void meter.current.close().catch(() => undefined); meter.current = null;
    if (alive.current) setLevel(0);
  }
  function discardUrl() { if (url.current) URL.revokeObjectURL(url.current); url.current = null; if (alive.current) setAudioUrl(null); }

  async function refresh(): Promise<void> {
    try {
      const response = await fetch('/api/speech/status', { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('The speech service is not running. Restart Saaf Hisaab with npm run dev.');
      const value = await response.json() as SpeechService;
      if (!['local', 'wispr'].includes(value.provider) || typeof value.ready !== 'boolean') throw new Error('The speech service returned an invalid status.');
      if (alive.current) { setService(value); setError(null); }
    } catch {
      if (alive.current) {
        const message = 'Speech service not connected. Restart Saaf Hisaab with npm run dev, then check the connection.';
        setService(current => ({ provider: current?.provider ?? 'local', ready: false, message, wisprConfigured: current?.wisprConfigured ?? false }));
        setError(message);
      }
    }
  }

  async function transcribe(id: number) {
    if (!rawAudio.current) return;
    updateStatus('transcribing'); setError(null);
    const controller = new AbortController(); request.current = controller;
    const timeout = setTimeout(() => controller.abort(), 90000);
    try {
      const converted = wav.current ?? await recordingToWav(rawAudio.current);
      if (serial.current !== id || !alive.current) return;
      wav.current = converted;
      const response = await fetch('/api/speech/transcribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: await audioBase64(converted), language: language.current }), signal: controller.signal });
      const result = await response.json().catch(() => ({})) as { text?: string; message?: string; error?: string; provider?: string };
      if (!response.ok) throw new Error(result.message || 'Transcription did not finish. Your recording is kept here so you can retry.');
      if (typeof result.text !== 'string' || !result.text.trim()) throw new Error('No speech was recognised. Play the recording to check your microphone, then try again.');
      if (result.provider !== 'local' && result.provider !== 'wispr') throw new Error('The transcription service did not identify its provider. Please retry.');
      if (serial.current === id && alive.current) {
        const provider = result.provider;
        setService(current => ({ provider, ready: true, message: 'Speech is ready.', wisprConfigured: current?.wisprConfigured ?? false, ...(provider === 'local' && current?.model ? { model: current.model } : {}) }));
        rawAudio.current = null; wav.current = null;
        callback.current(result.text.trim());
      }
    } catch (caught) {
      if (serial.current === id && alive.current) setError(caught instanceof DOMException && caught.name === 'AbortError' ? 'Transcription took too long. Your recording is kept here; retry when the service is ready.' : caught instanceof Error ? caught.message : 'Could not transcribe this recording. Try again.');
    } finally {
      clearTimeout(timeout);
      if (serial.current === id && alive.current) { request.current = null; updateStatus('idle'); }
    }
  }

  async function start(onTranscript: (text: string) => void, selectedLanguage = 'en') {
    if (state.current !== 'idle') return;
    setError(null);
    if (!supported) { setError('Microphone recording is unavailable in this browser. Open Saaf Hisaab in Chrome, or use the installed Wispr Flow shortcut in the text box.'); return; }
    const id = ++serial.current;
    rawAudio.current = null; wav.current = null; discardUrl();
    callback.current = onTranscript; language.current = selectedLanguage;
    updateStatus('requesting');
    try {
      const response = await fetch('/api/speech/status', { signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw new Error('The speech service is not running. Restart Saaf Hisaab with npm run dev.');
      const availability = await response.json() as SpeechService;
      if (serial.current !== id || !alive.current) return;
      setService(availability);
      if (!availability.ready) throw new Error(availability.message || 'Speech setup is not complete.');
      const capture = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (serial.current !== id || !alive.current) { capture.getTracks().forEach(track => track.stop()); return; }
      stream.current = capture;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(type => MediaRecorder.isTypeSupported(type));
      const next = new MediaRecorder(capture, mimeType ? { mimeType } : undefined);
      recorder.current = next; rawAudio.current = null; wav.current = null; discardUrl();
      const chunks: Blob[] = [];
      next.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      next.onerror = () => { if (serial.current === id) { cancel(); setError('The microphone stopped unexpectedly. Please try a new recording.'); } };
      next.onstop = () => {
        if (serial.current !== id || !alive.current) return;
        releaseMicrophone();
        const recording = new Blob(chunks, { type: next.mimeType || mimeType || 'audio/webm' });
        rawAudio.current = recording; url.current = URL.createObjectURL(recording); setAudioUrl(url.current);
        void transcribe(id);
      };
      next.start(250); setSeconds(0); updateStatus('recording');
      const started = Date.now();
      timer.current = setInterval(() => {
        if (serial.current !== id || !alive.current) return;
        const elapsed = Math.floor((Date.now() - started) / 1000); setSeconds(elapsed);
        if (elapsed >= 59 && next.state === 'recording') stop();
      }, 250);
      try {
        const context = new AudioContext(); meter.current = context;
        const analyser = context.createAnalyser(); analyser.fftSize = 256;
        context.createMediaStreamSource(capture).connect(analyser);
        const samples = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => { if (!alive.current || serial.current !== id || state.current !== 'recording') return; analyser.getByteTimeDomainData(samples); setLevel(Math.min(1, Math.sqrt(samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length) * 5)); frame.current = requestAnimationFrame(tick); };
        void context.resume().catch(() => undefined); tick();
      } catch { /* Audio metering is optional; recording can continue without it. */ }
    } catch (caught) {
      if (serial.current !== id || !alive.current) return;
      releaseMicrophone(); updateStatus('idle');
      const denied = caught instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(caught.name);
      setError(denied ? 'Microphone access was blocked. Allow microphone access for this page, or open it in Chrome. Wispr Flow desktop dictation also works in the text box.' : caught instanceof Error ? caught.message : 'Could not open the microphone. Check your input device and try again.');
    }
  }
  function stop() { if (recorder.current?.state === 'recording') { updateStatus('transcribing'); recorder.current.stop(); releaseMicrophone(); } }
  function cancel() {
    serial.current++; request.current?.abort(); request.current = null;
    if (recorder.current) { recorder.current.onstop = null; if (recorder.current.state !== 'inactive') recorder.current.stop(); }
    recorder.current = null; releaseMicrophone(); rawAudio.current = null; wav.current = null; discardUrl();
    updateStatus('idle'); if (alive.current) { setError(null); setSeconds(0); }
  }
  async function retry() { if (state.current === 'idle' && rawAudio.current) await transcribe(++serial.current); }
  useEffect(() => {
    alive.current = true;
    void refresh().catch(() => { if (alive.current) setService({ provider: 'local', ready: false, message: 'Speech service not connected. Restart the app with npm run dev.', wisprConfigured: false }); });
    return () => { alive.current = false; cancel(); };
  }, []);
  return { supported, status, seconds, level, error, audioUrl, service, start, stop, cancel, retry, refresh };
}
