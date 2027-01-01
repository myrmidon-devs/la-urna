import { useEffect, useRef, useState } from 'react';
import { Developer } from './components/Developer';
import { Rules } from './components/Rules';
import { Button, Dialog, ResetContext, SettingsContext } from './components/ui';
import { checkPlayers, initialState, isSetup, recommendedWords } from './engine/engine';
import { ROUNDS } from './engine/rounds';
import { SAMPLE_PLAYERS, SAMPLE_TEAMS } from './engine/samples';
import type { Phase } from './engine/types';
import { Squads } from './components/Squads';
import { SoundSettings } from './components/SoundSettings';
import { setMuted, sounds } from './lib/audio';
import { playIntro } from './lib/intro';
import { setMood, setMusicOn } from './lib/music';
import { useGhostTapGuard, useWakeLock } from './lib/hooks';
import { clearDrafts, wipeStorage } from './lib/storage';
import { dispatch, gameNow, getState, replaceState, useGame } from './lib/store';
import { isGiver, leaveGame, useNet } from './net/session';
import { canPlayOnline, cleanCode, CODE_LENGTH } from './net/transport';
import { Enter, HowToPlay, Joining, Lobby, OnlineWords } from './screens/Online';
import { Paused, Playing, Ready, RoundIntro, TurnEnd } from './screens/Play';
import { Final, RoundEnd } from './screens/Results';
import { Players, Summary, Teams, Words } from './screens/Setup';
import { Tutorial } from './screens/Tutorial';
import { Welcome } from './screens/Welcome';

type Modal = 'menu' | 'rules' | 'replace' | 'leave' | 'sound' | null;
/** Pantallas previas a la partida, que no dependen del motor. */
type Panel = 'home' | 'how' | 'mode' | 'host' | 'join' | null;

/** Enlace de invitación: la dirección acaba en #CÓDIGO. */
const invited = (): string => {
  const code = cleanCode(location.hash.slice(1));
  return canPlayOnline() && code.length === CODE_LENGTH ? code : '';
};

function startNew(): void {
  leaveGame();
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
  const net = useNet();
  const guest = net?.role === 'client';
  useWakeLock(net !== null);
  const inProgress = s.phase !== 'welcome' && s.phase !== 'final';
  // Al abrir con una partida a medias se elige: continuarla o empezar de cero.
  const [panel, setPanel] = useState<Panel>(() => (invited() && !net ? 'join' : inProgress || net ? 'home' : null));
  const setAtHome = (on: boolean) => setPanel(on ? 'home' : null);
  const atHome = panel === 'home';
  // Cambia con cada partida nueva para que ninguna pantalla conserve datos de la anterior.
  const [game, setGame] = useState(0);
  const [intro, setIntro] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [pending, setPending] = useState<() => void>(() => startNew);

  // Al salir de la app, bloquear el móvil o recargar, el turno se queda en pausa.
  useEffect(() => {
    const pause = () => dispatch({ type: 'PAUSE', now: gameNow() });
    const onHide = () => document.hidden && pause();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', pause);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', pause);
    };
  }, []);

  // Música: tranquila entre turnos y con más ritmo durante el juego. En la ronda de sonidos
  // y en pausa se calla. En línea solo suena en un móvil, para que no se pisen.
  const inTurn = panel === null && s.phase === 'playing';
  const quiet = intro || guest || (panel === null && (s.phase === 'paused' || (inTurn && ROUNDS[s.round]!.icon === 'sound')));
  useEffect(() => {
    setMood(quiet ? null : inTurn ? 'play' : 'calm', inTurn ? s.deadline : null);
  }, [quiet, inTurn, s.deadline]);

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
    else if (!isGiver(s)) return; // en línea solo suena el móvil de quien da las pistas
    else if (hits > b.hits) sounds.hit(s.turn?.streak);
    else if (passes > b.passes) sounds.pass();
  }, [s.phase, hits, passes, s.turn?.endedBy, s.turn?.streak]);

  /** Modo desarrollador: lo mismo que ve alguien que abre el juego por primera vez. */
  const freshStart = () => {
    leaveGame();
    setMuted(false);
    setMusicOn(true);
    wipeStorage();
    replaceState(initialState());
    setGame((n) => n + 1);
    setPanel(null);
    close();
    setIntro(true);
    void playIntro().then(() => setIntro(false));
  };
  const openSound = () => setModal('sound');
  const openMenu = () => {
    dispatch({ type: 'PAUSE', now: gameNow() });
    // Si el tiempo se agotó justo al abrirlo, manda la pantalla de resultados.
    if (getState().phase !== 'turnEnd' || s.phase === 'turnEnd') setModal('menu');
  };
  const begin = (start: () => void) => {
    const go = () => {
      setAtHome(false);
      start();
      setGame((n) => n + 1);
      setModal(null);
    };
    if (inProgress || net) {
      setPending(() => go);
      setModal('replace');
    } else go();
  };
  const close = () => setModal(null);
  const askReset = () => {
    if (guest) return setModal('leave');
    dispatch({ type: 'PAUSE', now: gameNow() });
    begin(startNew);
  };
  const newGame = () => begin(() => { startNew(); setPanel('mode'); });
  const leave = () => {
    leaveGame();
    setGame((n) => n + 1);
    setAtHome(true);
    close();
  };
  const samePlayers = () => {
    dispatch({ type: 'REMATCH' });
    setGame((n) => n + 1);
    setAtHome(false);
    close();
  };

  const screen = () => {
    if (panel === 'how') return <Tutorial onClose={() => setPanel('home')} onPlay={newGame} />;
    if (panel === 'mode')
      return <HowToPlay onBack={() => { dispatch({ type: 'BACK' }); setPanel(null); }} onOne={() => setPanel(null)} onMany={() => setPanel('host')} />;
    if (panel === 'host') return <Enter mode="host" onBack={() => setPanel('mode')} onDone={() => setPanel(null)} />;
    if (panel === 'join')
      return <Enter mode="join" code={invited()} onBack={() => setPanel('home')} onDone={() => setPanel(null)} />;
    if (!atHome && net && guest && (!net.synced || net.problem)) return <Joining net={net} onLeave={leave} />;
    if (atHome || s.phase === 'welcome')
      return (
        <Welcome
          canContinue={inProgress || guest}
          onContinue={() => setAtHome(false)}
          onNew={newGame}
          onJoin={canPlayOnline() ? () => begin(() => { startNew(); dispatch({ type: 'BACK' }); setPanel('join'); }) : undefined}
          onHow={() => setPanel('how')}
          onSound={() => setModal('sound')}
        />
      );
    const p = { s, onMenu: openMenu };
    switch (s.phase) {
      case 'teams': return <Teams s={s} />;
      case 'players': return <Players s={s} />;
      case 'lobby': return net ? <Lobby s={s} /> : <Teams s={s} />;
      case 'words': return net ? <OnlineWords s={s} /> : <Words s={s} />;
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

  const screenKey = panel ?? (guest && (!net?.synced || net.problem) ? 'joining' : `${game}-${s.phase}-${s.round}-${s.writerOpen}`);
  const guardTap = useGhostTapGuard(screenKey);
  const round = ROUNDS[s.round]!;
  return (
    <ResetContext.Provider value={askReset}>
    <SettingsContext.Provider value={openSound}>
      <div className="frame" key={screenKey} onClickCapture={guardTap}>{screen()}</div>
      {net && !panel && (net.status !== 'on' || net.silent) && (!guest || (net.synced && !net.problem)) && (
        <p className="offline" role="status">{net.status === 'connecting' ? 'Conectando…' : net.status === 'on' ? `Sin señal del móvil de ${s.players.find((p) => p.id === s.hostId)?.name}` : 'Sin conexión. Reconectando…'}</p>
      )}

      {modal === 'menu' && !isSetup(s) && (
        <Dialog title={net ? `Partida ${net.code}` : 'Partida en pausa'} onClose={close}>
          <Button onClick={close}>SEGUIR JUGANDO</Button>
          <Squads s={s} />
          <SoundSettings />
          <Button kind="pass" onClick={() => setModal('rules')}>Reglas de la ronda</Button>
          <Button kind="pass" onClick={askReset}>{guest ? 'Salir de la partida' : 'Empezar de cero'}</Button>
          {!guest && <Button kind="quiet" onClick={() => { setAtHome(true); close(); }}>Salir al inicio (se guarda)</Button>}
        </Dialog>
      )}
      {modal === 'sound' && (
        <Dialog title="Ajustes" onClose={close}>
          <SoundSettings />
          <Developer onFreshStart={freshStart} onDemo={() => begin(startDemo)} />
          <Button onClick={close}>HECHO</Button>
        </Dialog>
      )}
      {modal === 'rules' && (
        <Dialog title={`Ronda ${s.round + 1}: ${round.name}`} onClose={close}>
          <Rules r={round} />
          <Button onClick={close}>VOLVER</Button>
        </Dialog>
      )}
      {modal === 'leave' && (
        <Dialog title="¿Salir de la partida?" onClose={close}>
          <p>Los demás seguirán sin ti.</p>
          <Button onClick={leave}>SALIR</Button>
          <Button kind="quiet" onClick={close}>Cancelar</Button>
        </Dialog>
      )}
      {modal === 'replace' && (
        <Dialog title="¿Empezar de cero?" onClose={close}>
          <p>{net ? 'Se cierra la partida para todos los móviles.' : 'Se borran las palabras y los puntos de la partida actual.'}</p>
          <Button onClick={pending}>BORRAR TODO</Button>
          {!guest && checkPlayers(s.players, s.teams.length) === null && (
            <Button kind="pass" onClick={samePlayers}>Mismos jugadores, palabras nuevas</Button>
          )}
          <Button kind="quiet" onClick={close}>Cancelar</Button>
        </Dialog>
      )}
    </SettingsContext.Provider>
    </ResetContext.Provider>
  );
}
