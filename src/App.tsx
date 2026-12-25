import { useEffect, useRef, useState } from 'react';
import { Rules } from './components/Rules';
import { Button, Dialog, ResetContext } from './components/ui';
import { checkPlayers, isSetup, recommendedWords } from './engine/engine';
import { ROUNDS } from './engine/rounds';
import { SAMPLE_PLAYERS, SAMPLE_TEAMS } from './engine/samples';
import type { Phase } from './engine/types';
import { isMuted, setMuted, sounds } from './lib/audio';
import { useGhostTapGuard } from './lib/hooks';
import { clearDrafts } from './lib/storage';
import { dispatch, getState, useGame } from './lib/store';
import { Paused, Playing, Ready, RoundIntro, TurnEnd } from './screens/Play';
import { Final, RoundEnd } from './screens/Results';
import { Players, Summary, Teams, Words } from './screens/Setup';
import { Welcome } from './screens/Welcome';

type Modal = 'menu' | 'rules' | 'replace' | null;

function startNew(): void {
  clearDrafts();
  dispatch({ type: 'NEW_GAME' });
}

function startDemo(): void {
  startNew();
  dispatch({ type: 'SET_TEAMS', names: SAMPLE_TEAMS });
  dispatch({
    type: 'SET_PLAYERS',
    players: SAMPLE_PLAYERS.map((name, i) => ({ id: `demo${i}`, name, team: i % 2 ? 1 : 0 })),
    wordsPerPlayer: recommendedWords(SAMPLE_PLAYERS.length),
  });
  dispatch({ type: 'FILL_WITH_SAMPLES' });
  dispatch({ type: 'GO_SUMMARY' });
}

export function App() {
  const s = useGame();
  const inProgress = s.phase !== 'welcome' && s.phase !== 'final';
  // Al abrir con una partida a medias se elige: continuarla o empezar de cero.
  const [atHome, setAtHome] = useState(inProgress);
  // Cambia con cada partida nueva para que ninguna pantalla conserve datos de la anterior.
  const [game, setGame] = useState(0);
  const [modal, setModal] = useState<Modal>(null);
  const [pending, setPending] = useState<() => void>(() => startNew);
  const [muted, setMutedState] = useState(isMuted);

  // Al salir de la app, bloquear el móvil o recargar, el turno se queda en pausa.
  useEffect(() => {
    const pause = () => dispatch({ type: 'PAUSE', now: Date.now() });
    const onHide = () => document.hidden && pause();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', pause);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', pause);
    };
  }, []);

  // Sonidos según lo que acaba de pasar en el juego.
  const before = useRef<{ phase: Phase; hits: number; passes: number }>({ phase: s.phase, hits: 0, passes: 0 });
  const hits = s.turn?.hits.length ?? 0;
  const passes = s.turn?.passes ?? 0;
  useEffect(() => {
    const b = before.current;
    before.current = { phase: s.phase, hits, passes };
    if (b.phase !== 'playing') {
      if (s.phase === 'final' && b.phase === 'roundEnd') sounds.fanfare();
      return;
    }
    if (s.phase === 'turnEnd') (s.turn?.endedBy === 'time' ? sounds.alarm : sounds.fanfare)();
    else if (hits > b.hits) sounds.hit(s.turn?.streak);
    else if (passes > b.passes) sounds.pass();
  }, [s.phase, hits, passes, s.turn?.endedBy, s.turn?.streak]);

  const testSound = () => {
    setMuted(false);
    setMutedState(false);
    sounds.test();
  };

  const openMenu = () => {
    dispatch({ type: 'PAUSE', now: Date.now() });
    // Si el tiempo se agotó justo al abrirlo, manda la pantalla de resultados.
    if (getState().phase !== 'turnEnd' || s.phase === 'turnEnd') setModal('menu');
  };
  const begin = (start: () => void) => {
    const go = () => {
      start();
      setGame((n) => n + 1);
      setAtHome(false);
      setModal(null);
    };
    if (inProgress) {
      setPending(() => go);
      setModal('replace');
    } else go();
  };
  const close = () => setModal(null);
  const askReset = () => {
    dispatch({ type: 'PAUSE', now: Date.now() });
    begin(startNew);
  };
  const samePlayers = () => {
    dispatch({ type: 'REMATCH' });
    setGame((n) => n + 1);
    setAtHome(false);
    close();
  };

  const screen = () => {
    if (atHome || s.phase === 'welcome')
      return (
        <Welcome
          canContinue={inProgress}
          onContinue={() => setAtHome(false)}
          onNew={() => begin(startNew)}
          onDemo={() => begin(startDemo)}
          onSound={testSound}
        />
      );
    const p = { s, onMenu: openMenu };
    switch (s.phase) {
      case 'teams': return <Teams s={s} />;
      case 'players': return <Players s={s} />;
      case 'words': return <Words s={s} />;
      case 'summary': return <Summary s={s} />;
      case 'roundIntro': return <RoundIntro {...p} />;
      case 'ready': return <Ready {...p} />;
      case 'playing': return <Playing {...p} />;
      case 'paused': return <Paused {...p} />;
      case 'turnEnd': return <TurnEnd {...p} />;
      case 'roundEnd': return <RoundEnd {...p} />;
      case 'final': return <Final s={s} onHome={() => setAtHome(true)} />;
    }
  };

  const screenKey = atHome ? 'home' : `${game}-${s.phase}-${s.round}-${s.writerOpen}`;
  const guardTap = useGhostTapGuard(screenKey);
  const round = ROUNDS[s.round]!;
  return (
    <ResetContext.Provider value={askReset}>
      <div className="frame" key={screenKey} onClickCapture={guardTap}>{screen()}</div>

      {modal === 'menu' && !isSetup(s) && (
        <Dialog title="Partida en pausa" onClose={close}>
          <Button onClick={close}>SEGUIR JUGANDO</Button>
          <Button kind="pass" onClick={() => setModal('rules')}>Reglas de la ronda</Button>
          <Button
            kind="pass"
            aria-pressed={!muted}
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
          >
            Sonido: {muted ? 'apagado' : 'encendido'}
          </Button>
          <Button kind="pass" onClick={testSound}>Probar sonido</Button>
          <Button kind="pass" onClick={askReset}>Empezar de cero</Button>
          <Button kind="quiet" onClick={() => { setAtHome(true); close(); }}>Salir al inicio (se guarda)</Button>
        </Dialog>
      )}
      {modal === 'rules' && (
        <Dialog title={`Ronda ${s.round + 1}: ${round.name}`} onClose={close}>
          <Rules r={round} />
          <Button onClick={close}>VOLVER</Button>
        </Dialog>
      )}
      {modal === 'replace' && (
        <Dialog title="¿Empezar de cero?" onClose={close}>
          <p>Se borran las palabras y los puntos de la partida actual.</p>
          <Button onClick={pending}>BORRAR TODO</Button>
          {checkPlayers(s.players, s.teams.length) === null && (
            <Button kind="pass" onClick={samePlayers}>Mismos jugadores, palabras nuevas</Button>
          )}
          <Button kind="quiet" onClick={close}>Cancelar</Button>
        </Dialog>
      )}
    </ResetContext.Provider>
  );
}
