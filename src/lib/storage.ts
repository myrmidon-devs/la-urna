import type { GameState } from '../engine/types';

const GAME = 'la-urna:partida';
const DRAFT = 'la-urna:borrador:';
const MUTED = 'la-urna:silencio';

export interface Saved {
  state: GameState;
  savedAt: number;
}

// El almacenamiento puede no existir (modo privado, marcos aislados): nunca debe romper el juego.
function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento se juega igual, solo no se recupera al recargar */
  }
}

export const isSaved = (x: unknown): x is Saved => {
  const s = (x as Saved | null)?.state;
  return s?.version === 1 && Array.isArray(s.words) && Array.isArray(s.players) && Array.isArray(s.history);
};

export const loadGame = (): Saved | null => {
  const x = read<Saved>(GAME);
  return isSaved(x) ? x : null;
};
export const saveGame = (state: GameState): void => write(GAME, { state, savedAt: Date.now() });

export const loadDraft = <T,>(key: string): T | null => read<T>(DRAFT + key);
export const saveDraft = (key: string, value: unknown): void => write(DRAFT + key, value);
export function clearDrafts(prefix = ''): void {
  try {
    Object.keys(localStorage)
      // El nombre propio se recuerda de una partida a otra.
      .filter((k) => k.startsWith(DRAFT + prefix) && k !== `${DRAFT}mi-nombre`)
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* nada que borrar */
  }
}

/** Con qué partida en línea estaba conectado este móvil. */
export interface SavedNet {
  role: 'host' | 'client';
  code: string;
  me: string;
  name: string;
  acks?: Record<string, number>;
}
const NET = 'la-urna:conexion';
export const loadNet = (): SavedNet | null => read<SavedNet>(NET);
export const saveNet = (n: SavedNet | null): void => write(NET, n);

const DEV = 'la-urna:desarrollador';
export const loadDev = (): boolean => read<boolean>(DEV) === true;
export const saveDev = (on: boolean): void => write(DEV, on);

/** Deja este móvil como si nunca hubiera abierto el juego. El modo desarrollador sigue puesto. */
export function wipeStorage(): void {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('la-urna:') && k !== DEV)
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* nada que borrar */
  }
}

export const loadMuted = (): boolean => read<boolean>(MUTED) === true;
const MUSIC = 'la-urna:musica';
export const loadMusic = (): boolean => read<boolean>(MUSIC) !== false;
export const saveMusic = (on: boolean): void => write(MUSIC, on);
export const saveMuted = (m: boolean): void => write(MUTED, m);
