export function encodeWav(samples: Float32Array, sampleRate = 16000): ArrayBuffer {
  if (sampleRate !== 16000 || !samples.length || samples.length > 16000 * 61) throw new Error('Use a recording shorter than one minute.');
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => { for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); write(8, 'WAVE');
  write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Number.isFinite(samples[i]) ? Math.max(-1, Math.min(1, samples[i])) : 0;
    view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
  }
  return buffer;
}

export async function recordingToWav(recording: Blob): Promise<Blob> {
  if (!recording.size) throw new Error('The microphone captured no audio. Try recording again.');
  const decoder = new AudioContext();
  let decoded: AudioBuffer;
  try { decoded = await decoder.decodeAudioData(await recording.arrayBuffer()); }
  catch { throw new Error('This browser could not read the recording. Try Chrome, or dictate with the installed Wispr Flow app.'); }
  finally { await decoder.close().catch(() => undefined); }
  if (decoded.duration < 0.2) throw new Error('That recording was too short. Speak for at least a second, then stop.');
  if (decoded.duration > 60.5) throw new Error('Record one update at a time, up to 60 seconds.');
  const output = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const source = output.createBufferSource(); source.buffer = decoded; source.connect(output.destination); source.start();
  const rendered = await output.startRendering();
  return new Blob([encodeWav(rendered.getChannelData(0))], { type: 'audio/wav' });
}

export async function audioBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
