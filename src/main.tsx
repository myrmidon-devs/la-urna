import { createRoot } from 'react-dom/client';
import { App } from './App';
import { playIntro } from './lib/intro';
import { clearDrafts, isSaved, loadGame, saveGame } from './lib/storage';
import { getNet, resume } from './net/session';
import { canPlayOnline } from './net/transport';
import { boot, getState } from './lib/store';

interface Hot {
  data?: unknown;
  ready?: (start: (data?: unknown) => void) => void;
  snapshot?: (get: () => unknown) => void;
}
// Solo existe cuando la app se abre publicada en Claude; en cualquier otro sitio se ignora.
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function start(data?: unknown): void {
  clearDrafts('palabras'); // restos de versiones anteriores
  const saved = isSaved(data) ? data : loadGame();
  // Una partida en línea no puede seguir donde no hay conexión.
  boot(saved?.state.hostId && !canPlayOnline() ? null : saved);
  resume();
  void playIntro();
  createRoot(document.getElementById('root')!).render(<App />);
}

hot?.snapshot?.(() => (getNet()?.role === 'client' ? {} : { state: getState(), savedAt: Date.now() }));

// Latido: si el navegador se cierra de golpe a mitad de turno, se pierde un segundo como mucho.
setInterval(() => getState().phase === 'playing' && getNet()?.role !== 'client' && saveGame(getState()), 1000);

if (hot?.ready) hot.ready(start);
else start(hot?.data);
