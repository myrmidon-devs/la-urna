import { useSyncExternalStore } from 'react';
import { initialState, reduce, restore } from '../engine/engine';
import type { Action, GameState } from '../engine/types';
import { type Saved, saveGame } from './storage';

let state: GameState = initialState();
const listeners = new Set<() => void>();

export const getState = (): GameState => state;

/** Aplica la acción y guarda al momento, sin esperar a que React pinte. */
export function dispatch(action: Action): void {
  const next = reduce(state, action);
  if (next === state) return;
  state = next;
  saveGame(state);
  listeners.forEach((l) => l());
}

export function boot(saved: Saved | null): void {
  if (saved) state = restore(saved.state, saved.savedAt);
}

export const useGame = (): GameState =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getState);
