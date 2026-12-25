import { useSyncExternalStore } from 'react';
import { initialState, reduce, restore } from '../engine/engine';
import type { Action, GameState } from '../engine/types';
import { type Saved, saveGame } from './storage';

let state: GameState = initialState();
let persist = true;
let clockOffset = 0;
/** En línea, la sesión decide si la acción se aplica aquí o se envía a quien creó la partida. */
let router: ((a: Action) => void) | null = null;
const listeners = new Set<() => void>();

export const getState = (): GameState => state;

/** Hora de la partida. En línea, todos usan el reloj del móvil que la creó. */
export const gameNow = (): number => Date.now() + clockOffset;
export const setClockOffset = (ms: number): void => {
  clockOffset = ms;
};
export const setRouter = (r: typeof router): void => {
  router = r;
};
/** Un invitado no guarda la partida: la guarda quien la creó. */
export const setPersist = (p: boolean): void => {
  persist = p;
};

export function replaceState(next: GameState): void {
  if (next === state) return;
  state = next;
  if (persist) saveGame(state);
  listeners.forEach((l) => l());
}

/** Aplica la acción y guarda al momento, sin esperar a que React pinte. */
export const apply = (action: Action): void => replaceState(reduce(state, action));

export const dispatch = (action: Action): void => (router ?? apply)(action);

export function boot(saved: Saved | null, keepTurn = false): void {
  if (saved) state = keepTurn ? { ...saved.state, writerOpen: false } : restore(saved.state, saved.savedAt);
}

export const useGame = (): GameState =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getState);
