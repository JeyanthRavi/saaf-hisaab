import { describe, expect, it } from 'vitest';
import { audioBase64, encodeWav } from './audio';

describe('speech audio encoding', () => {
  it('creates actual mono 16kHz PCM WAV, with clipped finite signed samples', () => {
    const wave = encodeWav(new Float32Array([-2, -0.5, 0, 0.5, 2, NaN]));
    const data = new DataView(wave);
    expect(new TextDecoder().decode(wave.slice(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(wave.slice(8, 12))).toBe('WAVE');
    expect(data.getUint16(22, true)).toBe(1);
    expect(data.getUint32(24, true)).toBe(16000);
    expect(data.getUint16(34, true)).toBe(16);
    expect(data.getUint32(40, true)).toBe(12);
    expect(Array.from({ length: 6 }, (_, i) => data.getInt16(44 + i * 2, true))).toEqual([-32768, -16384, 0, 16384, 32767, 0]);
  });
  it('refuses empty, unsupported and unbounded audio', () => {
    expect(() => encodeWav(new Float32Array())).toThrow();
    expect(() => encodeWav(new Float32Array(1), 48000)).toThrow();
    expect(() => encodeWav(new Float32Array(16000 * 62))).toThrow();
  });
  it('base64-encodes audio bytes without changing them', async () => {
    const wave = encodeWav(new Float32Array([0, 0.5]));
    const encoded = await audioBase64(new Blob([wave]));
    expect(Uint8Array.from(atob(encoded), character => character.charCodeAt(0))).toEqual(new Uint8Array(wave));
  });
});
