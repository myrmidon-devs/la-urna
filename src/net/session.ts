import { useSyncExternalStore } from 'react';
import { checkWords, MAX_PLAYERS, initialState, publicState, reduce, restore, type WordError } from '../engine/engine';
import type { Action, GameState } from '../engine/types';
import { loadGame, loadNet, saveNet } from '../lib/storage';
import { apply, boot, getState, replaceState, setClockOffset, setPersist, setRouter } from '../lib/store';
import { type Cipher, cipherFor } from './cipher';
import { claudePage, openClaudeRoom } from './claudeRoom';
import { openMqtt } from './mqtt';
import { type Link, type LinkStatus, newCode, type Role } from './transport';

/**
 * Cada uno con su móvil. Quien crea la partida tiene el estado bueno y ejecuta el motor.
 * Los invitados le mandan acciones numeradas hasta que confirma haberlas recibido, y él
 * reparte el estado cada vez que cambia. Así da igual que se pierda algún mensaje.
 * Quien da las pistas aplica además sus aciertos al momento, sin esperar respuesta.
 */
export type Problem = 'started' | 'full' | 'removed' | 'nobody' | 'closed';

export interface Net {
  role: Role;
  code: string;
  me: string;
  name: string;
  /** Un invitado aún no ha recibido la partida. */
  synced: boolean;
  status: LinkStatus | 'connecting';
  problem: Problem | null;
  /** Palabras rechazadas en el último envío. */
  wordErrors: (WordError | null)[] | null;
  /** Solo invitados: el móvil que lleva la partida lleva un rato callado. */
  silent: boolean;
  /** Solo quien crea: última señal de cada invitado. */
  seen: Record<string, number>;
}

type Numbered = { seq: number; action: Action };
interface FromClient {
  id: string;
  name: string;
  todo: Numbered[];
}
interface Closed {
  closed: true;
}
interface FromHost {
  state: GameState;
  now: number;
  rev: number;
  acks: Record<string, number>;
  problems: Record<string, Problem>;
  wordErrors: Record<string, (WordError | null)[]>;
}

const HOST_BEAT_MS = 3000;
const CLIENT_BEAT_MS = 6000;
const RESEND_MS = 1500;
/** Margen para que lleguen los aciertos hechos justo antes de acabar el tiempo. */
const LATE_MS = 1500;
export const AWAY_MS = 20_000;

const TURN_ACTIONS = new Set<Action['type']>(['START_TURN', 'HIT', 'PASS', 'TICK', 'PAUSE', 'RESUME', 'TOGGLE_ANNUL', 'NEXT']);

let net: Net | null = null;
let link: Link | null = null;
let cipher: Cipher | null = null;
let run = 0; // cambia al conectar o salir: descarta lo que llegue tarde de una sesión anterior
let timers: ReturnType<typeof setInterval>[] = [];
let queue: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

// Quien crea
let acks: Record<string, number> = {};
let problems: Record<string, Problem> = {};
let wordErrors: Record<string, (WordError | null)[]> = {};
let rev = Date.now();
let scheduled = false;
// Invitado
let todo: Numbered[] = [];
let seq = 0;
let offset: number | null = null;
let joined = false;
let lastRev = -1;
let base: GameState | null = null;
let heardHost = 0;

export const getNet = (): Net | null => net;
export const useNet = (): Net | null =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getNet);

function patch(p: Partial<Net>): void {
  if (!net) return;
  net = { ...net, ...p };
  listeners.forEach((l) => l());
}

export const isGiver = (s: GameState): boolean => !net || s.turn?.playerId === net.me;
export const isHost = (): boolean => net?.role !== 'client';

const newId = (): string => `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function send(msg: FromHost | FromClient | Closed): void {
  const mine = run;
  // En cola: cifrar es asíncrono y los mensajes tienen que salir en orden.
  queue = queue
    .then(async () => {
      if (mine === run && cipher && link) link.send(await cipher.seal(JSON.stringify(msg)));
    })
    .catch(() => {});
}

/* ---------- quien crea la partida ---------- */

function broadcast(): void {
  if (scheduled) return;
  scheduled = true;
  setTimeout(() => {
    scheduled = false;
    if (net?.role === 'host') send({ state: publicState(getState()), now: Date.now(), rev, acks, problems, wordErrors });
  }, 20);
}

const keepAcks = (): void => {
  if (net?.role === 'host') saveNet({ role: 'host', code: net.code, me: net.me, name: net.name, acks });
};

function hostDispatch(a: Action): void {
  const s = getState();
  if (!isGiver(s)) {
    if (a.type === 'PAUSE') return; // solo pausa quien tiene la palabra delante
    if (a.type === 'TICK') a = { ...a, now: a.now - LATE_MS };
  }
  apply(a);
  if (getState() !== s) {
    rev++;
    broadcast();
  }
}

/** Lo que un invitado puede hacer: lo suyo y, si da las pistas, su turno. */
function permitted(a: Action, id: string): Action | null {
  const s = getState();
  switch (a.type) {
    case 'JOIN':
    case 'LEAVE':
    case 'SET_TEAM':
    case 'SUBMIT_WORDS':
      return { ...a, playerId: id };
    case 'NEXT':
      return s.phase === 'turnEnd' && s.turn?.playerId === id ? a : null;
    default:
      return TURN_ACTIONS.has(a.type) && s.turn?.playerId === id ? a : null;
  }
}

function fromClient(m: FromClient): void {
  if (!net || typeof m.id !== 'string' || !Array.isArray(m.todo) || m.id === net.me) return;
  patch({ seen: { ...net.seen, [m.id]: Date.now() } });
  const before = getState();
  for (const { seq: n, action } of m.todo) {
    if (!(n > (acks[m.id] ?? 0))) continue;
    acks = { ...acks, [m.id]: n };
    const a = permitted(action, m.id);
    if (!a) continue;
    const s = getState();
    if (a.type === 'JOIN' && !s.players.some((p) => p.id === m.id)) {
      const why = s.players.length >= MAX_PLAYERS ? 'full' : s.phase !== 'lobby' ? 'started' : null;
      const { [m.id]: _old, ...rest } = problems;
      problems = why ? { ...rest, [m.id]: why } : rest;
    }
    if (a.type === 'SUBMIT_WORDS') wordErrors = { ...wordErrors, [m.id]: checkWords(s, m.id, a.texts.map(String)) };
    apply(a);
  }
  keepAcks();
  if (getState() !== before) rev++;
  broadcast();
}

/* ---------- invitados ---------- */

const report = (): void => {
  if (net?.role === 'client') send({ id: net.me, name: net.name, todo });
};

function clientDispatch(a: Action): void {
  if (TURN_ACTIONS.has(a.type)) {
    const s = getState();
    if (!isGiver(s)) return;
    const next = reduce(s, a);
    if (next === s) return;
    replaceState(next);
  }
  todo = [...todo, { seq: ++seq, action: a }];
  report();
}

function fromHost(m: FromHost | Closed): void {
  if (!net) return;
  if ('closed' in m) return patch({ problem: 'closed' });
  if (!m.state?.players) return;
  heardHost = Date.now();
  if (net.silent) patch({ silent: false });
  // El mensaje más rápido es el que da la mejor estimación del reloj de quien creó la partida.
  const sample = m.now - Date.now();
  if (offset === null || sample > offset) setClockOffset((offset = sample));

  const ack = m.acks[net.me] ?? 0;
  todo = todo.filter((t) => t.seq > ack);
  const inside = m.state.players.some((p) => p.id === net!.me);
  const problem = inside ? null : (m.problems[net.me] ?? (joined ? 'removed' : null));
  joined ||= inside;
  const errors = m.wordErrors[net.me] ?? null;
  if (problem !== net.problem || JSON.stringify(errors) !== JSON.stringify(net.wordErrors)) patch({ problem, wordErrors: errors });

  if (m.rev !== lastRev) {
    lastRev = m.rev;
    base = m.state;
  } else if (todo.length === 0 && base === null) return;
  if (!base) return;
  if (!net.synced) patch({ synced: true });
  // Encima de lo confirmado se vuelve a poner lo que aún está en camino.
  const next = todo.reduce((s, t) => (TURN_ACTIONS.has(t.action.type) ? reduce(s, t.action) : s), base);
  if (JSON.stringify(next) !== JSON.stringify(getState())) replaceState(next);
}

/* ---------- conexión ---------- */

function connect(role: Role, code: string, me: string, name: string): void {
  const mine = ++run;
  net = { role, code, me, name, synced: role === 'host', status: 'connecting', problem: null, wordErrors: null, silent: false, seen: {} };
  listeners.forEach((l) => l());
  setPersist(role === 'host');
  setRouter(role === 'host' ? hostDispatch : clientDispatch);
  saveNet({ role, code, me, name, acks });

  const onMessage = (text: string) => {
    if (mine !== run) return;
    cipher
      ?.open(text)
      .then((plain) => {
        if (mine !== run) return;
        const m = JSON.parse(plain);
        if (role === 'host') fromClient(m as FromClient);
        else fromHost(m as FromHost | Closed);
      })
      .catch(() => {}); // mensaje ajeno o estropeado
  };
  const onStatus = (status: LinkStatus) => {
    if (mine !== run) return;
    patch({ status });
    if (status !== 'on') return;
    if (role === 'host') broadcast();
    else report();
  };

  void (async () => {
    try {
      const c = await cipherFor(code);
      if (mine !== run) return;
      cipher = c;
      const open = claudePage()?.use ? openClaudeRoom : openMqtt;
      const l = await open(`${code}:${c.room}`, role, onMessage, onStatus);
      if (mine !== run) return l.close();
      link = l;
      if (role === 'host') broadcast();
      else report();
    } catch {
      onStatus('failed');
    }
  })();

  timers =
    role === 'host'
      ? [setInterval(broadcast, HOST_BEAT_MS)]
      : [
          setInterval(report, CLIENT_BEAT_MS),
          setInterval(() => todo.length > 0 && report(), RESEND_MS),
          setInterval(() => {
            if (net && !base && net.status === 'on' && Date.now() - started > 8000 && !net.problem) patch({ problem: 'nobody' });
            if (net && base && !net.silent && Date.now() - heardHost > 10_000) patch({ silent: true });
          }, 1000),
        ];
  const started = Date.now();
}

function disconnect(): void {
  run++;
  timers.forEach(clearInterval);
  timers = [];
  link?.close();
  link = cipher = net = base = offset = null;
  joined = false;
  lastRev = -1;
  todo = [];
  acks = {};
  problems = {};
  wordErrors = {};
  setClockOffset(0);
  setRouter(null);
  setPersist(true);
  saveNet(null);
  listeners.forEach((l) => l());
}

export function hostGame(name: string): void {
  disconnect();
  const me = newId();
  apply({ type: 'HOST_GAME', playerId: me, name });
  connect('host', newCode(), me, name);
}

export function joinGame(code: string, name: string, me = newId()): void {
  disconnect();
  seq = Date.now(); // siempre mayor que lo ya confirmado, aunque se recargue la página
  connect('client', code, me, name);
  clientDispatch({ type: 'JOIN', playerId: me, name });
}

/** Deja la partida en línea. Un invitado recupera lo que tuviera guardado en su móvil. */
export function leaveGame(): void {
  const wasClient = net?.role === 'client';
  if (net && link && cipher) {
    // Se despide y cierra después, sin hacer esperar a nadie.
    const l = link;
    const bye: FromClient | Closed = wasClient
      ? { id: net.me, name: net.name, todo: [...todo, { seq: ++seq, action: { type: 'LEAVE', playerId: net.me } }] }
      : { closed: true };
    void cipher.seal(JSON.stringify(bye)).then((x) => {
      // Nadie va a confirmar una despedida: se repite por si se pierde.
      [0, 300, 700].forEach((ms) => setTimeout(() => l.send(x), ms));
      setTimeout(() => l.close(), 1000);
    });
    link = null;
  }
  disconnect();
  if (wasClient) {
    const own = loadGame();
    replaceState(own && !own.state.hostId ? restore(own.state, own.savedAt) : initialState());
  }
}

/** Al abrir la app: vuelve a la partida en línea en la que estaba este móvil. */
export function resume(): void {
  const n = loadNet();
  if (!n) return;
  if (n.role === 'client') {
    joinGame(n.code, n.name, n.me);
    return;
  }
  const saved = loadGame();
  if (saved?.state.hostId !== n.me) return saveNet(null);
  // Si la palabra la tiene otro móvil, su turno sigue; si la tenía este, vuelve en pausa.
  boot(saved, saved.state.turn?.playerId !== n.me);
  acks = n.acks ?? {};
  rev = Date.now();
  connect('host', n.code, n.me, n.name);
}
