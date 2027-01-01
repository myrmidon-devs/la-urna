/** Posición del equipo en `teams`, desde 0. */
export type TeamIndex = number;

export type Phase =
  | 'welcome'
  | 'teams'
  | 'lobby' // solo en línea: se van uniendo jugadores
  | 'players'
  | 'words'
  | 'summary'
  | 'roundIntro'
  | 'ready' // cambio de equipo: el cronómetro aún no corre
  | 'playing'
  | 'paused'
  | 'turnEnd'
  | 'roundEnd'
  | 'final';

export interface Player {
  id: string;
  name: string;
  team: TeamIndex;
}

export interface Word {
  id: string;
  text: string;
  playerId: string;
}

export type TurnEndReason = 'time' | 'empty';

export interface Turn {
  round: number; // 0..3
  number: number; // número de turno dentro de la ronda, desde 1
  team: TeamIndex;
  playerId: string; // quien da las pistas
  hits: string[]; // ids de palabras acertadas
  annulled: string[]; // aciertos retirados al revisar el turno
  passes: number; // veces que se ha pulsado PASAR
  /** Aciertos seguidos sin pasar. Opcionales: las partidas guardadas antiguas no los tienen. */
  streak?: number;
  bestStreak?: number;
  endedBy: TurnEndReason | null;
  /** Milisegundos que sobraban al vaciarse la urna. Opcional por las partidas antiguas. */
  left?: number;
}

export interface GameState {
  version: 1;
  phase: Phase;
  teams: string[];
  players: Player[];
  words: Word[];
  /** Opcional: las partidas guardadas antiguas no lo tienen (eran dos). */
  wordsPerPlayer?: number;
  /** Introducción de palabras: a quién le toca y si ya tiene el móvil en la mano. */
  writerId: string | null;
  writerOpen: boolean;

  /** Cada uno con su móvil: quién creó la partida. Sin este campo, se juega con un solo móvil. */
  hostId?: string;

  round: number;
  /** Palabras de la ronda que siguen en la urna, ya mezcladas. */
  urn: string[];
  /** Palabras pasadas en este turno: vuelven a la urna si se agota o al acabar. */
  aside: string[];
  current: string | null;
  turn: Turn | null;
  /** Turnos cerrados. La puntuación siempre se calcula a partir de aquí. */
  history: Turn[];

  /** Momento exacto (epoch ms) en que acaba el turno en marcha. */
  deadline: number | null;
  /** Tiempo que queda cuando el cronómetro está parado. */
  remaining: number;
  /** Último ACERTADA/PASAR, para ignorar toques dobles. */
  lastTap: number;
}

export type Action =
  | { type: 'NEW_GAME' }
  | { type: 'LOAD'; state: GameState }
  | { type: 'GO_TEAMS' }
  | { type: 'SET_TEAMS'; names: string[] }
  | { type: 'SET_PLAYERS'; players: Player[]; wordsPerPlayer: number }
  | { type: 'SELECT_WRITER'; playerId: string }
  | { type: 'OPEN_WRITER' }
  | { type: 'CLOSE_WRITER' }
  | { type: 'SAVE_WORDS'; playerId: string; texts: string[] }
  | { type: 'FILL_WITH_SAMPLES' }
  | { type: 'GO_SUMMARY' }
  | { type: 'BACK' }
  | { type: 'START_GAME' }
  | { type: 'ROUND_READY' }
  | { type: 'START_TURN'; now: number }
  | { type: 'HIT'; wordId: string; now: number }
  | { type: 'PASS'; wordId: string; now: number }
  | { type: 'TICK'; now: number }
  | { type: 'PAUSE'; now: number }
  | { type: 'RESUME'; now: number }
  | { type: 'TOGGLE_ANNUL'; wordId: string }
  | { type: 'NEXT' }
  | { type: 'REMATCH' }
  // Partida en línea
  | { type: 'HOST_GAME'; playerId: string; name: string }
  | { type: 'JOIN'; playerId: string; name: string }
  | { type: 'LEAVE'; playerId: string }
  | { type: 'SET_TEAM'; playerId: string; team: TeamIndex }
  | { type: 'START_WORDS'; wordsPerPlayer: number }
  | { type: 'SUBMIT_WORDS'; playerId: string; texts: string[] }
  | { type: 'CHANGE_GIVER' };
