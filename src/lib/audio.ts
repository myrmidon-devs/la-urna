import { loadMusic, loadMuted, saveMuted } from './storage';

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let stale = false;
let keeper: HTMLAudioElement | null = null;
let muted = loadMuted();

/** Salida de sonido, para la música. null hasta el primer toque. */
export const audioOut = () => (ctx && out ? { ctx, out } : null);

export const isMuted = (): boolean => muted;
export function setMuted(m: boolean): void {
  muted = m;
  saveMuted(m);
  unlockAudio();
}

// En iPhone el motor de sonido puede quedarse mudo tras bloquear el móvil o cambiar
// de app aunque diga que funciona: al volver se crea uno nuevo con el primer toque.
document.addEventListener('visibilitychange', () => {
  stale = true;
  if (document.hidden) keeper?.pause();
});

/** Un segundo de silencio en WAV. */
function silence(): string {
  const n = 8000;
  const b = new Uint8Array(44 + n).fill(128, 44);
  const v = new DataView(b.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + n, true); text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, n, true); v.setUint32(28, n, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  text(36, 'data'); v.setUint32(40, n, true);
  return `data:audio/wav;base64,${btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''))}`;
}

/**
 * Con el iPhone en silencio, el sonido generado por una web no se oye. Si la página
 * se declara reproductor (o tiene un audio en marcha, aunque sea mudo), sí.
 */
function playThroughSilentMode(): void {
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
  } catch {
    /* no disponible: queda el audio mudo */
  }
  const ua = navigator.userAgent;
  // El iPad se presenta como un Mac con pantalla táctil.
  const ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (!ios) return;
  if (!keeper) {
    keeper = new Audio(silence());
    keeper.loop = true;
  }
  if (keeper.paused) void keeper.play().catch(() => {});
}

/** Los móviles solo permiten sonido tras un toque: se llama desde los botones. */
export function unlockAudio(): void {
  if (muted && !loadMusic()) {
    keeper?.pause(); // con todo apagado se deja libre el sonido del móvil
    return;
  }
  try {
    playThroughSilentMode();
    if (ctx && (stale || ctx.state === 'closed')) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
    stale = false;
    if (!ctx) {
      ctx = new AudioContext();
      // Sube el volumen general sin que sature cuando se juntan varias notas.
      const gain = ctx.createGain();
      gain.gain.value = 2.2;
      const limiter = ctx.createDynamicsCompressor();
      gain.connect(limiter).connect(ctx.destination);
      out = gain;
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    ctx = null;
  }
}

function tone(freq: number, at: number, length: number, type: OscillatorType = 'sine', volume = 0.25): void {
  if (!ctx || !out || muted) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(out);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

const buzz = (pattern: number | number[]): void => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* sin vibración */
  }
};

export const sounds = {
  start: () => [523, 784].forEach((f, i) => tone(f, i * 0.12, 0.2, 'triangle')),
  /** Sube de tono con la racha. */
  hit: (streak = 1) => {
    const up = 2 ** (Math.min(streak - 1, 7) / 12);
    [660, 880, 1320].forEach((f, i) => tone(f * up, i * 0.06, 0.2, 'triangle', 0.3));
    buzz(streak >= 3 ? [25, 40, 45] : 30);
  },
  pass: () => {
    [300, 200].forEach((f, i) => tone(f, i * 0.1, 0.16, 'triangle', 0.28));
    buzz([15, 40, 15]);
  },
  tick: () => tone(1100, 0, 0.06, 'square', 0.07),
  alarm: () => {
    for (let i = 0; i < 4; i++) {
      tone(880, i * 0.34, 0.16, 'square', 0.28);
      tone(660, i * 0.34 + 0.16, 0.16, 'square', 0.28);
    }
    buzz([200, 100, 200, 100, 400]);
  },
  test: () => {
    unlockAudio();
    sounds.alarm();
  },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.13, i === 3 ? 0.6 : 0.2, 'triangle', 0.3)),
};
