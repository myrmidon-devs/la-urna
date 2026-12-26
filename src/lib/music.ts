import { audioOut, unlockAudio } from './audio';
import { loadMusic, saveMusic } from './storage';
import { gameNow } from './store';

/**
 * Música de fondo compuesta sobre la marcha: una rueda de cuatro acordes con marimba,
 * bajo y percusión. Las notas de la marimba cambian en cada vuelta, así que no cansa
 * como un bucle grabado, y no hay ningún archivo que descargar.
 */
export type Mood = 'calm' | 'play' | null;

interface Style {
  bpm: number;
  volume: number;
  /** Probabilidad de que suene cada nota de la marimba. */
  busy: number;
  drums: boolean;
}
const STYLES: Record<'calm' | 'play' | 'hurry', Style> = {
  calm: { bpm: 92, volume: 0.3, busy: 0.55, drums: false },
  play: { bpm: 112, volume: 0.24, busy: 0.8, drums: true }, // más baja: hay que oír las pistas
  hurry: { bpm: 140, volume: 0.3, busy: 1, drums: true },
};

const CHORDS = [
  { bass: 38, notes: [62, 65, 69, 72, 76] },
  { bass: 43, notes: [59, 65, 69, 74, 76] },
  { bass: 36, notes: [60, 64, 67, 71, 74] },
  { bass: 45, notes: [60, 64, 67, 72, 76] },
];
const MARIMBA = [0, 3, 6, 10, 12, 14];
const BASS: Record<number, number> = { 0: 0, 6: 0, 8: 7, 14: 12 };
const CLAVE = [0, 6, 12, 20, 24]; // en dos compases de 16

let on = loadMusic();
let mood: Mood = null;
let deadline: number | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let bus: GainNode | null = null;
let noise: AudioBuffer | null = null;
let step = 0;
let next = 0;

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function pluck(ctx: AudioContext, midi: number, at: number, length: number, volume: number, type: OscillatorType): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.value = hz(midi);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(volume, at + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(env).connect(bus!);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function shaker(ctx: AudioContext, at: number, volume: number): void {
  const src = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const env = ctx.createGain();
  src.buffer = noise;
  filter.type = 'highpass';
  filter.frequency.value = 6500;
  env.gain.setValueAtTime(volume, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  src.connect(filter).connect(env).connect(bus!);
  src.start(at);
  src.stop(at + 0.06);
}

function kick(ctx: AudioContext, at: number): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.frequency.setValueAtTime(120, at);
  osc.frequency.exponentialRampToValueAtTime(48, at + 0.12);
  env.gain.setValueAtTime(0.5, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
  osc.connect(env).connect(bus!);
  osc.start(at);
  osc.stop(at + 0.22);
}

function playStep(ctx: AudioContext, n: number, at: number, style: Style): void {
  const s = n % 16;
  const chord = CHORDS[Math.floor(n / 16) % CHORDS.length]!;
  const bass = BASS[s];
  if (bass !== undefined && (style.drums || s !== 14)) pluck(ctx, chord.bass + bass, at, 0.45, 0.42, 'triangle');
  if (MARIMBA.includes(s) && Math.random() < style.busy) {
    const note = chord.notes[Math.floor(Math.random() * chord.notes.length)]!;
    const high = Math.random() < 0.25 ? 12 : 0;
    pluck(ctx, note + high, at, 0.38, 0.26, 'sine');
    pluck(ctx, note + high + 24, at, 0.07, 0.06, 'sine'); // golpe de la baqueta
  }
  if (s % 2 === 0) shaker(ctx, at, s % 8 === 4 ? 0.13 : 0.05);
  if (!style.drums) return;
  if (s % 8 === 0) kick(ctx, at);
  if (CLAVE.includes(n % 32)) pluck(ctx, 93, at, 0.05, 0.12, 'triangle');
}

/** Va apuntando notas con un poco de antelación: así no se nota si el móvil va cargado. */
function tick(): void {
  const audio = audioOut();
  if (!audio || audio.ctx.state !== 'running' || !mood) return;
  const { ctx, out } = audio;
  if (!bus || bus.context !== ctx) {
    bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(out);
    noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.1), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    next = 0;
  }
  const hurry = deadline !== null && deadline - gameNow() <= 10_000;
  const style = STYLES[hurry ? 'hurry' : mood];
  bus.gain.setTargetAtTime(style.volume, ctx.currentTime, 0.25);
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + 0.3) {
    playStep(ctx, step++, next, style);
    next += 60 / style.bpm / 4;
  }
}

function update(): void {
  const wanted = on && mood !== null && !document.hidden;
  if (wanted && timer === null) {
    step = 0;
    timer = setInterval(tick, 100);
  } else if (!wanted && timer !== null) {
    clearInterval(timer);
    timer = null;
    // Se apaga en un momento, sin chasquido.
    if (bus) bus.gain.setTargetAtTime(0, bus.context.currentTime, 0.06);
  }
}
document.addEventListener('visibilitychange', update);

/** Ambiente según la pantalla. Con `end` (hora de fin del turno) se acelera en los últimos 10 segundos. */
export function setMood(m: Mood, end: number | null = null): void {
  mood = m;
  deadline = end;
  update();
}

export const isMusicOn = (): boolean => on;
export function setMusicOn(value: boolean): void {
  on = value;
  saveMusic(value);
  unlockAudio();
  update();
}
