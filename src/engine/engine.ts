import { ROUNDS } from './rounds';
import { SAMPLE_WORDS } from './samples';
import type { Action, GameState, Player, TeamIndex, Turn, TurnEndReason, Word } from './types';

/** Duración de un turno en cada ronda (0 a 3). */
export const turnMs = (round: number): number => ROUNDS[round]!.seconds * 1000;
export const MAX_WORDS_PER_PLAYER = 5;
/** Veces que se puede PASAR en cada turno, igual en las cuatro rondas. */
export const MAX_PASSES = 2;
/** Quien vacía la urna acertando estas palabras o menos repite al empezar la ronda siguiente. */
export const SHORT_TURN_WORDS = 3;
/** También repite si la vacía gastando esta parte del turno o menos (10 s de 30). */
export const SHORT_TURN_TIME = 1 / 3;
export const TOTAL_ROUNDS = 4;
export const MIN_TEAMS = 2;
export const MAX_TEAMS = 4;
export const MIN_PER_TEAM = 2;
export const MAX_PLAYERS = 20;
export const MAX_WORD_LENGTH = 28;
export const MAX_NAME_LENGTH = 16;
/** Dos toques más seguidos que esto se tratan como uno solo. */
export const TAP_GUARD_MS = 350;

type Rng = () => number;

export const initialState = (): GameState => ({
  version: 1,
  phase: 'welcome',
  teams: ['', ''],
  players: [],
  words: [],
  writerId: null,
  writerOpen: false,
  round: 0,
  urn: [],
  aside: [],
  current: null,
  turn: null,
  history: [],
  deadline: null,
  remaining: turnMs(0),
  lastTap: 0,
});

/* ---------- utilidades ---------- */

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const cleanText = (s: string): string => s.trim().replace(/\s+/g, ' ');

/** «  Café » y «cafe» son la misma palabra; «caña» y «cana», no. */
export const normalize = (s: string): string =>
  cleanText(s)
    .toLocaleLowerCase('es')
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0001/g, 'ñ');

/** Palabras por persona recomendadas: la urna queda siempre entre 12 y 22 palabras. */
export const recommendedWords = (players: number): number => (players <= 6 ? 3 : players <= 11 ? 2 : 1);

/* ---------- consultas ---------- */

export const wordsEach = (s: GameState): number => s.wordsPerPlayer ?? 2;

export const wordsOf = (s: GameState, playerId: string): Word[] =>
  s.words.filter((w) => w.playerId === playerId);

export const isDone = (s: GameState, playerId: string): boolean =>
  wordsOf(s, playerId).length === wordsEach(s);

export const wordText = (s: GameState, id: string | null): string =>
  s.words.find((w) => w.id === id)?.text ?? '';

export const teamPlayers = (s: GameState, team: TeamIndex): Player[] =>
  s.players.filter((p) => p.team === team);

export const playerName = (s: GameState, id: string): string =>
  s.players.find((p) => p.id === id)?.name ?? '';

export const turnPoints = (t: Turn): number => t.hits.length - t.annulled.length;

const allTurns = (s: GameState): Turn[] => (s.turn ? [...s.history, s.turn] : s.history);

export function score(s: GameState, team: TeamIndex, round?: number): number {
  return allTurns(s)
    .filter((t) => t.team === team && (round === undefined || t.round === round))
    .reduce((sum, t) => sum + turnPoints(t), 0);
}

/** Equipos con más puntos, en la partida o en una ronda. Más de uno = empate. */
export function leaders(s: GameState, round?: number): TeamIndex[] {
  const points = s.teams.map((_, t) => score(s, t, round));
  const top = Math.max(...points);
  return points.flatMap((p, t) => (p === top ? [t] : []));
}

/** Palabras sin acertar en la ronda, incluida la que está en pantalla. */
export const wordsLeft = (s: GameState): number =>
  s.urn.length + s.aside.length + (s.current ? 1 : 0) + (s.turn?.annulled.length ?? 0);

/**
 * El turno que cerró la ronda apenas dio para jugar: quedaban muy pocas palabras o duró muy poco.
 * El primer turno de la ronda no cuenta: tuvo la urna entera para él.
 */
export function wasCutShort(t: Turn | undefined): boolean {
  if (!t || t.endedBy !== 'empty' || t.annulled.length > 0 || t.number === 1) return false;
  const used = turnMs(t.round) - (t.left ?? 0);
  return t.hits.length <= SHORT_TURN_WORDS || used <= turnMs(t.round) * SHORT_TURN_TIME;
}

/** Turno que se compensa al empezar la ronda siguiente, si lo hay. */
export function compensated(s: GameState): Turn | null {
  const last = s.history[s.history.length - 1];
  const between = s.phase === 'roundEnd' || s.phase === 'roundIntro' || s.turn?.number === 1;
  return between && last && wasCutShort(last) ? last : null;
}

export const passesLeft = (s: GameState): number => Math.max(0, MAX_PASSES - (s.turn?.passes ?? 0));

/** Hace falta que queden pases y otra palabra a la que pasar. */
export const canPass = (s: GameState): boolean => passesLeft(s) > 0 && s.urn.length + s.aside.length > 0;

export const isSetup = (s: GameState): boolean =>
  ['welcome', 'teams', 'lobby', 'players', 'words', 'summary'].includes(s.phase);

export type WordError = 'empty' | 'repeated' | 'taken';

/** Revisa las palabras de un jugador. null = correcta. */
export function checkWords(
  s: GameState,
  playerId: string,
  texts: readonly string[],
): (WordError | null)[] {
  const taken = new Set(s.words.filter((w) => w.playerId !== playerId).map((w) => normalize(w.text)));
  const all = texts.map(normalize);
  return all.map((n, i) => (!n ? 'empty' : taken.has(n) ? 'taken' : all.indexOf(n) < i ? 'repeated' : null));
}

export function checkTeams(names: readonly string[]): string | null {
  if (names.length < MIN_TEAMS || names.length > MAX_TEAMS) return `Podéis jugar de ${MIN_TEAMS} a ${MAX_TEAMS} equipos.`;
  if (names.some((n) => !cleanText(n))) return 'Poned nombre a todos los equipos.';
  if (new Set(names.map(normalize)).size < names.length) return 'No puede haber dos equipos con el mismo nombre.';
  return null;
}

/** Reparte por turnos si algún jugador se ha quedado sin equipo o algún equipo sin jugadores. */
export function fitTeams(players: Player[], teams: number): Player[] {
  const used = new Set(players.map((p) => p.team));
  const ok = used.size === teams && players.every((p) => p.team < teams);
  return ok ? players : players.map((p, i) => ({ ...p, team: i % teams }));
}

export function checkPlayers(players: readonly Player[], teams: number): string | null {
  const min = teams * MIN_PER_TEAM;
  if (players.length < min) return `Con ${teams} equipos hacen falta al menos ${min} jugadores.`;
  if (players.some((p) => !cleanText(p.name))) return 'Falta el nombre de algún jugador.';
  if (new Set(players.map((p) => normalize(p.name))).size < players.length)
    return 'Hay dos jugadores con el mismo nombre.';
  if (Array.from({ length: teams }, (_, t) => players.filter((p) => p.team === t).length).some((n) => n < MIN_PER_TEAM))
    return 'Cada equipo necesita al menos dos jugadores.';
  return null;
}

/** Palabras de ejemplo que todavía no están en la urna. */
export function freshSamples(s: GameState, avoid: string[] = [], rng: Rng = Math.random): string[] {
  const used = new Set([...s.words.map((w) => w.text), ...avoid].map(normalize));
  return shuffle(SAMPLE_WORDS.filter((w) => !used.has(normalize(w))), rng);
}

/* ---------- transiciones internas ---------- */

function startRound(s: GameState, round: number, rng: Rng): GameState {
  // Aquí vuelven TODAS las palabras a la urna, mezcladas de nuevo.
  return {
    ...s,
    phase: 'roundIntro',
    round,
    urn: shuffle(s.words.map((w) => w.id), rng),
    aside: [],
    current: null,
    turn: null,
    deadline: null,
    remaining: turnMs(round),
  };
}

function prepareTurn(s: GameState): GameState {
  const last = s.history[s.history.length - 1];
  // Si el último de la ronda casi no pudo jugar, empieza él la siguiente.
  const again = last && wasCutShort(last) ? last : null;
  const team: TeamIndex = again ? again.team : last ? (last.team + 1) % s.teams.length : 0;
  const mates = teamPlayers(s, team);
  // Los turnos compensados no gastan el puesto de nadie en la rotación del equipo.
  const played = s.history.filter((t) => t.team === team && !wasCutShort(t)).length;
  return {
    ...s,
    phase: 'ready',
    current: null,
    aside: [],
    deadline: null,
    remaining: turnMs(s.round),
    turn: {
      round: s.round,
      number: s.history.filter((t) => t.round === s.round).length + 1,
      team,
      playerId: again?.playerId ?? mates[played % mates.length]?.id ?? '',
      hits: [],
      annulled: [],
      passes: 0,
      endedBy: null,
    },
  };
}

/** Saca la siguiente palabra. Si solo quedan pasadas, vuelven a circular. */
function draw(s: GameState, rng: Rng): GameState {
  let { urn, aside } = s;
  if (urn.length === 0 && aside.length > 0) {
    // La última pasada va al final para que no reaparezca al instante.
    const last = aside[aside.length - 1]!;
    urn = [...shuffle(aside.slice(0, -1), rng), last];
    aside = [];
  }
  const [current = null, ...rest] = urn;
  return { ...s, urn: rest, aside, current };
}

function endTurn(s: GameState, reason: TurnEndReason, rng: Rng, left = 0): GameState {
  if (!s.turn) return s;
  const back = [...s.urn, ...s.aside, ...(s.current ? [s.current] : [])];
  return {
    ...s,
    phase: 'turnEnd',
    urn: shuffle(back, rng),
    aside: [],
    current: null,
    deadline: null,
    remaining: 0,
    turn: { ...s.turn, endedBy: reason, left },
  };
}

/** Valida un toque de ACERTADA/PASAR. Devuelve null si hay que ignorarlo. */
function acceptsTap(s: GameState, wordId: string, now: number): boolean {
  return (
    s.phase === 'playing' &&
    s.turn !== null &&
    s.current !== null &&
    s.current === wordId &&
    now - s.lastTap >= TAP_GUARD_MS
  );
}

function withWords(s: GameState, playerId: string, texts: string[]): GameState {
  const mine: Word[] = texts.map((t, i) => ({
    id: `${playerId}-${i}`,
    text: cleanText(t).slice(0, MAX_WORD_LENGTH),
    playerId,
  }));
  return { ...s, words: [...s.words, ...mine] };
}

/** Dos «Ana» en la misma partida: la segunda pasa a ser «Ana 2». */
function freeName(s: GameState, wanted: string): string {
  const base = cleanText(wanted).slice(0, MAX_NAME_LENGTH) || 'Jugador';
  const taken = new Set(s.players.map((p) => normalize(p.name)));
  let name = base;
  for (let n = 2; taken.has(normalize(name)); n++) name = `${base.slice(0, MAX_NAME_LENGTH - 3)} ${n}`;
  return name;
}

const clampWords = (n: number): number => Math.min(MAX_WORDS_PER_PLAYER, Math.max(1, Math.round(n) || 1));

const nextWriter = (s: GameState): string | null =>
  s.players.find((p) => !isDone(s, p.id))?.id ?? null;

/* ---------- reductor ---------- */

export function reduce(s: GameState, a: Action, rng: Rng = Math.random): GameState {
  switch (a.type) {
    case 'NEW_GAME':
      return { ...initialState(), phase: 'teams' };

    case 'LOAD':
      return a.state;

    case 'GO_TEAMS':
      return s.phase === 'welcome' ? { ...s, phase: 'teams' } : s;

    case 'SET_TEAMS': {
      if (s.phase !== 'teams' || checkTeams(a.names)) return s;
      return { ...s, teams: a.names.map(cleanText), players: fitTeams(s.players, a.names.length), phase: s.hostId ? 'lobby' : 'players' };
    }

    case 'SET_PLAYERS': {
      if (s.phase !== 'players' || checkPlayers(a.players, s.teams.length)) return s;
      const players = a.players.map((p) => ({ ...p, name: cleanText(p.name) }));
      const each = clampWords(a.wordsPerPlayer);
      const ids = new Set(players.map((p) => p.id));
      const next: GameState = {
        ...s,
        players,
        wordsPerPlayer: each,
        // Si cambia el número de palabras, todos vuelven a escribir las suyas.
        words: each === wordsEach(s) ? s.words.filter((w) => ids.has(w.playerId)) : [],
        phase: 'words',
        writerOpen: false,
      };
      return { ...next, writerId: nextWriter(next) };
    }

    case 'SELECT_WRITER':
      // Quien ya ha metido sus palabras no se puede volver a abrir: nadie debe poder verlas.
      return s.phase === 'words' && !s.writerOpen && !isDone(s, a.playerId) && s.players.some((p) => p.id === a.playerId)
        ? { ...s, writerId: a.playerId }
        : s;

    case 'OPEN_WRITER':
      return s.phase === 'words' && s.writerId && !isDone(s, s.writerId) ? { ...s, writerOpen: true } : s;

    case 'CLOSE_WRITER':
      return s.phase === 'words' ? { ...s, writerOpen: false } : s;

    case 'SAVE_WORDS': {
      if (s.phase !== 'words' || !s.writerOpen || s.writerId !== a.playerId || isDone(s, a.playerId)) return s;
      if (a.texts.length !== wordsEach(s) || checkWords(s, a.playerId, a.texts).some(Boolean)) return s;
      const next = { ...withWords(s, a.playerId, a.texts), writerOpen: false };
      return { ...next, writerId: nextWriter(next) };
    }

    case 'FILL_WITH_SAMPLES': {
      if (s.phase !== 'words') return s;
      const pool = freshSamples(s, [], rng);
      const added = s.players
        .filter((p) => !isDone(s, p.id))
        .flatMap((p) => Array.from({ length: wordsEach(s) }, (_, i) => ({ id: `${p.id}-${i}`, text: pool.pop()!, playerId: p.id })));
      return { ...s, words: [...s.words, ...added], writerId: null, writerOpen: false };
    }

    case 'GO_SUMMARY':
      return s.phase === 'words' && s.players.every((p) => isDone(s, p.id))
        ? { ...s, phase: 'summary', writerOpen: false }
        : s;

    case 'BACK':
      if (s.phase === 'teams') return { ...s, phase: 'welcome' };
      if (s.phase === 'lobby') return { ...s, phase: 'teams' };
      if (s.phase === 'words' && s.hostId) return { ...s, phase: 'lobby' };
      if (s.phase === 'players') return { ...s, phase: 'teams' };
      if (s.phase === 'words') return { ...s, phase: 'players', writerOpen: false };
      if (s.phase === 'summary') return { ...s, phase: 'words', writerId: null };
      return s;

    case 'START_GAME':
      // En línea no hay resumen: se empieza en cuanto todos han enviado sus palabras.
      if (s.phase !== 'summary' && !(s.hostId && s.phase === 'words' && s.players.every((p) => isDone(s, p.id)))) return s;
      return startRound({ ...s, history: [] }, 0, rng);

    case 'ROUND_READY':
      return s.phase === 'roundIntro' ? prepareTurn(s) : s;

    case 'START_TURN':
      if (s.phase !== 'ready') return s;
      return { ...draw(s, rng), phase: 'playing', deadline: a.now + turnMs(s.round), lastTap: a.now };

    case 'HIT': {
      if (s.phase === 'playing' && a.now >= s.deadline!) return endTurn(s, 'time', rng);
      if (!acceptsTap(s, a.wordId, a.now)) return s;
      const streak = (s.turn!.streak ?? 0) + 1;
      const hit: GameState = {
        ...s,
        current: null,
        lastTap: a.now,
        turn: { ...s.turn!, hits: [...s.turn!.hits, a.wordId], streak, bestStreak: Math.max(streak, s.turn!.bestStreak ?? 0) },
      };
      const next = draw(hit, rng);
      return next.current ? next : endTurn(next, 'empty', rng, s.deadline! - a.now);
    }

    case 'PASS': {
      if (s.phase === 'playing' && a.now >= s.deadline!) return endTurn(s, 'time', rng);
      if (!acceptsTap(s, a.wordId, a.now) || !canPass(s)) return s;
      return draw(
        {
          ...s,
          aside: [...s.aside, a.wordId],
          current: null,
          lastTap: a.now,
          turn: { ...s.turn!, passes: s.turn!.passes + 1, streak: 0 },
        },
        rng,
      );
    }

    case 'TICK':
      return s.phase === 'playing' && a.now >= s.deadline! ? endTurn(s, 'time', rng) : s;

    case 'PAUSE': {
      if (s.phase !== 'playing') return s;
      const remaining = s.deadline! - a.now;
      if (remaining <= 0) return endTurn(s, 'time', rng);
      return { ...s, phase: 'paused', deadline: null, remaining: Math.min(remaining, turnMs(s.round)) };
    }

    case 'RESUME':
      return s.phase === 'paused'
        ? { ...s, phase: 'playing', deadline: a.now + s.remaining, lastTap: a.now }
        : s;

    case 'TOGGLE_ANNUL': {
      if (s.phase !== 'turnEnd' || !s.turn?.hits.includes(a.wordId)) return s;
      const { annulled } = s.turn;
      return {
        ...s,
        turn: {
          ...s.turn,
          annulled: annulled.includes(a.wordId)
            ? annulled.filter((id) => id !== a.wordId)
            : [...annulled, a.wordId],
        },
      };
    }

    case 'NEXT': {
      if (s.phase === 'turnEnd' && s.turn) {
        const closed: GameState = {
          ...s,
          // Los aciertos retirados vuelven a la urna de esta ronda.
          urn: shuffle([...s.urn, ...s.turn.annulled], rng),
          history: [...s.history, s.turn],
          turn: null,
        };
        return closed.urn.length === 0 ? { ...closed, phase: 'roundEnd' } : prepareTurn(closed);
      }
      if (s.phase === 'roundEnd')
        return s.round + 1 < TOTAL_ROUNDS ? startRound(s, s.round + 1, rng) : { ...s, phase: 'final' };
      return s;
    }

    case 'HOST_GAME':
      return {
        ...initialState(),
        phase: 'teams',
        hostId: a.playerId,
        players: [{ id: a.playerId, name: freeName(initialState(), a.name), team: 0 }],
      };

    case 'JOIN': {
      if (s.phase !== 'lobby' || s.players.some((p) => p.id === a.playerId) || s.players.length >= MAX_PLAYERS) return s;
      const sizes = s.teams.map((_, t) => teamPlayers(s, t).length);
      const team = sizes.indexOf(Math.min(...sizes));
      return { ...s, players: [...s.players, { id: a.playerId, name: freeName(s, a.name), team }] };
    }

    case 'LEAVE': {
      if (a.playerId === s.hostId) return s;
      const players = s.players.filter((p) => p.id !== a.playerId);
      // Una vez escribiendo, solo se puede quitar a alguien si los equipos siguen completos.
      const ok = s.phase === 'lobby' || (s.hostId && s.phase === 'words' && !checkPlayers(players, s.teams.length));
      return ok ? { ...s, players, words: s.words.filter((w) => w.playerId !== a.playerId) } : s;
    }

    case 'SET_TEAM':
      return s.phase === 'lobby' && s.teams[a.team] !== undefined
        ? { ...s, players: s.players.map((p) => (p.id === a.playerId ? { ...p, team: a.team } : p)) }
        : s;

    case 'START_WORDS': {
      if (s.phase !== 'lobby' || checkPlayers(s.players, s.teams.length)) return s;
      const each = clampWords(a.wordsPerPlayer);
      return { ...s, phase: 'words', wordsPerPlayer: each, words: each === wordsEach(s) ? s.words : [] };
    }

    case 'SUBMIT_WORDS':
      return s.hostId && s.phase === 'words' && s.players.some((p) => p.id === a.playerId) && !isDone(s, a.playerId)
        && a.texts.length === wordsEach(s) && !checkWords(s, a.playerId, a.texts).some(Boolean)
        ? withWords(s, a.playerId, a.texts)
        : s;

    case 'CHANGE_GIVER': {
      // Por si a quien le toca se ha quedado sin batería o sin conexión.
      if (!s.hostId || !s.turn || (s.phase !== 'ready' && s.phase !== 'paused')) return s;
      const mates = teamPlayers(s, s.turn.team);
      const i = mates.findIndex((p) => p.id === s.turn!.playerId);
      return { ...s, turn: { ...s.turn, playerId: mates[(i + 1) % mates.length]!.id } };
    }

    case 'REMATCH':
      // Mismos equipos y jugadores, urna vacía y marcador a cero. Vale en cualquier momento.
      return checkPlayers(s.players, s.teams.length) === null
        ? {
            ...initialState(),
            hostId: s.hostId,
            phase: s.hostId ? 'lobby' : 'words',
            teams: s.teams,
            players: s.players,
            wordsPerPlayer: s.wordsPerPlayer,
            writerId: s.players[0]?.id ?? null,
          }
        : s;
  }
}

/**
 * Recupera una partida guardada. Si el turno estaba en marcha vuelve en pausa,
 * con el tiempo que quedaba al guardarse, para no perder segundos ni enseñar la palabra.
 */
export function restore(saved: GameState, savedAt: number, rng: Rng = Math.random): GameState {
  // Una partida guardada cuando los turnos eran más largos se adapta a la duración actual.
  const s = { ...saved, writerOpen: false, lastTap: 0, remaining: Math.min(saved.remaining, turnMs(saved.round)) };
  return s.phase === 'playing' ? reduce(s, { type: 'PAUSE', now: savedAt }, rng) : s;
}

/**
 * Lo que ven los demás móviles: las palabras viajan en blanco, salvo las del turno,
 * que necesita quien da las pistas (y las acertadas, para revisarlas al final).
 */
export function publicState(s: GameState): GameState {
  const inTurn = s.turn && ['ready', 'playing', 'paused', 'turnEnd'].includes(s.phase);
  const visible = new Set(
    !inTurn ? [] : s.phase === 'turnEnd' ? s.turn!.hits : [...s.urn, ...s.aside, ...s.turn!.hits, s.current ?? ''],
  );
  return { ...s, words: s.words.map((w) => (visible.has(w.id) ? w : { ...w, text: '' })) };
}
