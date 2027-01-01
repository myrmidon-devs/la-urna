import { type CSSProperties, useContext, type ReactNode, useEffect, useRef, useState } from 'react';
import { CountUp } from '../components/CountUp';
import { RoundArt } from '../components/RoundArt';
import { Rules } from '../components/Rules';
import { ScoreBar } from '../components/ScoreBar';
import { join, matesOf, MyTeam, Squads } from '../components/Squads';
import { Button, ResetContext, Screen, Title } from '../components/ui';
import { canPass, compensated, MAX_PASSES, passesLeft, playerName, turnPoints, turnMs, wordsLeft, wordText } from '../engine/engine';
import { ROUNDS } from '../engine/rounds';
import type { GameState } from '../engine/types';
import { sounds } from '../lib/audio';
import { useFitScreen, useFitText, useTimeLeft, useWakeLock } from '../lib/hooks';
import { dispatch, gameNow, getState } from '../lib/store';
import { AWAY_MS, isGiver, isHost, useNet } from '../net/session';

interface Props {
  s: GameState;
  onMenu: () => void;
}

const next = () => dispatch({ type: 'NEXT' });
export const words = (n: number) => `${n} ${n === 1 ? 'palabra' : 'palabras'}`;

/** En lugar del botón, para quien no tiene que pulsar nada en este momento. */
export const Waiting = ({ children }: { children: ReactNode }) => <p className="waiting" role="status">{children}</p>;

export const hostName = (s: GameState): string => playerName(s, s.hostId ?? '');

/**
 * Con un móvil para todos, la pantalla lleva el color de quien juega. Cada uno con el suyo,
 * lleva siempre el de su equipo: si juega otro, su información va en una ficha aparte.
 */
function useSide(s: GameState): { rival: boolean; tone: string } {
  const net = useNet();
  const playing = s.turn!.team;
  const mine = net ? (s.players.find((p) => p.id === net.me)?.team ?? playing) : playing;
  return { rival: mine !== playing, tone: `t${mine}` };
}

const Eyes = () => (
  <svg className="eyes" viewBox="0 0 160 80" aria-hidden="true">
    <ellipse cx="44" cy="40" rx="36" ry="38" fill="#fffaf2" />
    <ellipse cx="116" cy="40" rx="36" ry="38" fill="#fffaf2" />
    <g className="pupils" fill="#2b0719"><circle cx="44" cy="42" r="16" /><circle cx="116" cy="42" r="16" /></g>
  </svg>
);

/** Ficha con el color del equipo que juega, para los móviles de los demás equipos. */
const RivalCard = ({ team, children }: { team: number; children: ReactNode }) => (
  <div className={`rival-card t${team}`}>{children}</div>
);

/** Quien creó la partida puede pasar el turno si a alguien se le ha ido el móvil. */
function ChangeGiver({ s }: { s: GameState }) {
  const net = useNet();
  if (net?.role !== 'host') return null;
  const id = s.turn!.playerId;
  const away = id !== net.me && Date.now() - (net.seen[id] ?? 0) > AWAY_MS;
  return (
    <>
      {away && <p className="error">El móvil de {playerName(s, id)} no responde.</p>}
      <Button kind="quiet" onClick={() => dispatch({ type: 'CHANGE_GIVER' })}>Que dé las pistas otra persona</Button>
    </>
  );
}

export function RoundIntro({ s, onMenu }: Props) {
  const r = ROUNDS[s.round]!;
  const block = useRef<HTMLDivElement>(null);
  useFitScreen(block);
  return (
    <Screen
      tone={`r${s.round}`}
      className="round-intro"
      top={<ScoreBar s={s} onMenu={onMenu} />}
      footer={
        isHost()
          ? <Button className="dark" onClick={() => dispatch({ type: 'ROUND_READY' })}>ENTENDIDO</Button>
          : <Waiting>{hostName(s)} empieza la ronda cuando estéis listos.</Waiting>
      }
    >
      <div ref={block} className="round-block">
        <div className="round-head">
          <Title>{r.name}</Title>
          <RoundArt icon={r.icon} />
        </div>
        <p className="goal">{r.goal}</p>
        <Rules r={r} />
        {s.round > 0 && <p className="hint">Han vuelto las {words(s.words.length)} de siempre, mezcladas de nuevo.</p>}
      </div>
    </Screen>
  );
}

export function Clock({ ms, total }: { ms: number; total: number }) {
  const seconds = Math.ceil(ms / 1000);
  const length = 2 * Math.PI * 52;
  return (
    <div className={`clock ${ms > 0 && seconds <= 10 ? 'hurry' : ''}`} role="timer" aria-label={`${seconds} segundos`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" className="track" />
        <circle cx="60" cy="60" r="52" className="fill" strokeDasharray={length} strokeDashoffset={length * (1 - ms / total)} />
      </svg>
      <b>{seconds}</b>
    </div>
  );
}

export function Ready({ s, onMenu }: Props) {
  const net = useNet();
  const t = s.turn!;
  const { rival, tone } = useSide(s);
  const mine = isGiver(s);
  const giver = playerName(s, t.playerId);
  const mates = matesOf(s, t.playerId);
  return (
    <Screen
      tone={tone}
      className="ready"
      top={<ScoreBar s={s} onMenu={onMenu} />}
      footer={
        <>
          {mine ? (
            <Button
              className="dark"
              onClick={() => {
                sounds.start();
                dispatch({ type: 'START_TURN', now: gameNow() });
              }}
            >
              COMENZAR TURNO
            </Button>
          ) : (
            <Waiting>Esperando a que {giver} empiece.</Waiting>
          )}
          <ChangeGiver s={s} />
        </>
      }
    >
      {rival ? (
        <>
          <Eyes />
          <RivalCard team={t.team}>
            <p className="lead">Ahora adivina</p>
            <Title>{s.teams[t.team]}</Title>
            <p className="lead">Da las pistas <strong>{giver}</strong></p>
            <p>{mates.length === 1 ? 'Adivina' : 'Adivinan'} {join(mates)}</p>
          </RivalCard>
        </>
      ) : (
        <>
          <p className="lead">{net ? 'Os toca' : 'Ahora adivina'}</p>
          <Title>{s.teams[t.team]}</Title>
          <Clock ms={turnMs(s.round)} total={turnMs(s.round)} />
          <p className="lead">{net && mine ? <strong>Tú das las pistas</strong> : <>Da las pistas <strong>{giver}</strong></>}</p>
        </>
      )}
      {net ? <MyTeam s={s} me={net.me} /> : <Squads s={s} />}
      <p className="hint center">
        {compensated(s) && 'Repite turno porque el anterior fue muy corto. '}
        {ROUNDS[s.round]!.name}. {wordsLeft(s) === 1 ? 'Queda' : 'Quedan'} {words(wordsLeft(s))} en la urna.
      </p>
    </Screen>
  );
}

/** Durante un turno, lo que ven los móviles que no tienen la palabra. */
function Watching({ s, onMenu }: Props) {
  const net = useNet();
  const t = s.turn!;
  const { rival, tone } = useSide(s);
  const giver = playerName(s, t.playerId);
  const ms = useTimeLeft(s.deadline, (now) => dispatch({ type: 'TICK', now }));
  const seconds = Math.ceil(ms / 1000);
  const top = <ScoreBar s={s} seconds={seconds} onMenu={onMenu} />;
  const round = ROUNDS[s.round]!.name;
  const tallies = (
    <div className="tallies">
      <Tally kind="hit" n={t.hits.length} label="acertadas" />
      <Tally kind="pass" n={t.passes} max={MAX_PASSES} label="pasadas" />
    </div>
  );
  if (rival)
    return (
      <Screen tone={tone} className="ready watching" top={top}>
        <Eyes />
        <Title>Estad atentos</Title>
        <RivalCard team={t.team}>
          <div className="now">
            <div>
              <p><strong>{s.teams[t.team]}</strong>{giver} da las pistas</p>
              {tallies}
            </div>
            <Clock ms={ms} total={turnMs(s.round)} />
          </div>
        </RivalCard>
        <p className="lead">
          {s.round + 1 < ROUNDS.length
            ? 'Quedaos con las palabras: vuelven a salir en la próxima ronda.'
            : 'Última ronda: vigilad que no hagan trampas.'}
        </p>
        {net && <MyTeam s={s} me={net.me} />}
        <p className="hint center">{round}</p>
      </Screen>
    );
  return (
    <Screen tone={tone} className={`ready play ${seconds <= 10 ? 'hurry' : ''}`} top={top}>
      <p className="lead">{giver} da las pistas</p>
      <Title>¡Adivinad!</Title>
      <Clock ms={ms} total={turnMs(s.round)} />
      {tallies}
      <p className="hint center">{round}. Decidlo en voz alta: marca los aciertos quien da las pistas.</p>
    </Screen>
  );
}

type FxKind = 'hit' | 'pass';

/** Papeleta que se va: a la puntuación si es acierto, fuera de la mesa si se pasa. */
interface Fx {
  key: number;
  kind: FxKind;
  text: string;
  streak: number;
  dx: number;
  dy: number;
}

const FX_MS = 800;
const BITS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2 + (i % 3) * 0.2;
  const reach = 120 + (i % 4) * 38;
  return {
    '--x': `${Math.round(Math.cos(angle) * reach)}px`,
    '--y': `${Math.round(Math.sin(angle) * reach)}px`,
    '--r': `${(i % 2 ? 1 : -1) * (180 + i * 20)}deg`,
    background: ['#ffd23f', '#14803f', '#fffaf2', '#f0386b'][i % 4],
  } as CSSProperties;
});

/** Número que salta cada vez que cambia. */
const Tally = ({ kind, n, max, label }: { kind: FxKind; n: number; max?: number; label: string }) => (
  <span className={`tally ${kind}`} role="img" aria-label={`${n}${max ? ` de ${max}` : ''} ${label}`}>
    <svg viewBox="0 0 24 24"><path d={kind === 'hit' ? 'm5 13 5 5 9-12' : 'M5 5l7 7-7 7M13 5l7 7-7 7'} /></svg>
    <b key={n} className={n ? 'bump' : ''}>{n}{max && `/${max}`}</b>
  </span>
);

function WordSlip({ text, fx }: { text: string; fx?: Fx }) {
  const box = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  useFitText(box, word, text);
  return (
    <div
      className={`word-slip ${fx ? `gone ${fx.kind}` : ''}`}
      style={fx && ({ '--dx': `${fx.dx}px`, '--dy': `${fx.dy}px` } as CSSProperties)}
      aria-hidden={!!fx}
    >
      <div ref={box}><span ref={word}>{text}</span></div>
      {fx && <strong className="stamp">{fx.kind === 'hit' ? '¡ACERTADA!' : 'PASADA'}</strong>}
    </div>
  );
}

export const Playing = (p: Props) => (isGiver(p.s) ? <Giving {...p} /> : <Watching {...p} />);

function Giving({ s, onMenu }: Props) {
  const t = s.turn!;
  const id = s.current!;
  const ms = useTimeLeft(s.deadline, (now) => dispatch({ type: 'TICK', now }));
  const seconds = Math.ceil(ms / 1000);
  const hurry = seconds <= 10;
  useWakeLock(true);
  useEffect(() => {
    if (seconds > 0 && seconds <= 10) sounds.tick();
  }, [seconds]);

  const slot = useRef<HTMLDivElement>(null);
  const [fx, setFx] = useState<Fx[]>([]);
  const last = fx[fx.length - 1];
  const [bump, setBump] = useState(0);

  const tap = (type: 'HIT' | 'PASS') => {
    const text = wordText(s, id);
    const before = getState();
    dispatch({ type, wordId: id, now: gameNow() });
    const after = getState();
    // Solo se anima lo que el motor ha dado por bueno (un doble toque, por ejemplo, no).
    if (after === before || after.phase !== 'playing') return;
    const from = slot.current?.getBoundingClientRect();
    const to = document.querySelector('.team.active b')?.getBoundingClientRect();
    const item: Fx = {
      key: Date.now(),
      kind: type === 'HIT' ? 'hit' : 'pass',
      text,
      streak: after.turn?.streak ?? 0,
      dx: from && to ? to.x + to.width / 2 - (from.x + from.width / 2) : 0,
      dy: from && to ? to.y + to.height / 2 - (from.y + from.height / 2) : -400,
    };
    if (item.kind === 'hit') setBump((n) => n + 1);
    setFx((list) => [...list, item]);
    setTimeout(() => setFx((list) => list.filter((f) => f !== item)), FX_MS);
  };
  return (
    <main className={`screen play tone-t${t.team} ${hurry ? 'hurry' : ''}`}>
      <ScoreBar s={s} seconds={seconds} bump={bump} onMenu={onMenu} />
      {last && <div key={last.key} className={`flash ${last.kind}`} />}
      <div className="stage">
        <div className="now">
          <div>
            <p><strong>{s.teams[t.team]}</strong>{ROUNDS[s.round]!.name}</p>
            <div className="tallies">
              <Tally kind="hit" n={t.hits.length} label="acertadas" />
              <Tally kind="pass" n={t.passes} max={MAX_PASSES} label="pasadas" />
            </div>
          </div>
          <Clock ms={ms} total={turnMs(s.round)} />
        </div>
        <div className="slot" ref={slot}>
          <WordSlip key={`${id}-${t.passes}-${t.hits.length}`} text={wordText(s, id)} />
          {fx.map((f) => <WordSlip key={f.key} text={f.text} fx={f} />)}
          {last?.kind === 'hit' && (
            <div key={last.key} className="burst" aria-hidden="true">
              {BITS.map((b, i) => <i key={i} style={b} />)}
              {last.streak >= 2 && <strong>¡{last.streak} seguidas!</strong>}
            </div>
          )}
        </div>
      </div>
      <footer>
        <div className="column dock">
          <Button kind="pass" disabled={!canPass(s)} onClick={() => tap('PASS')}>
            PASAR
            <small>{passesLeft(s) === 0 ? 'No quedan pases' : canPass(s) ? `Te ${passesLeft(s) === 1 ? 'queda 1' : `quedan ${passesLeft(s)}`}` : 'Es la última'}</small>
          </Button>
          <Button kind="hit" onClick={() => tap('HIT')}>ACERTADA</Button>
        </div>
      </footer>
      <p className="sr" role="status">{hurry ? 'Quedan 10 segundos' : ''}</p>
    </main>
  );
}

export function Paused({ s, onMenu }: Props) {
  const net = useNet();
  const reset = useContext(ResetContext);
  const giver = playerName(s, s.turn!.playerId);
  const mine = isGiver(s);
  const { tone } = useSide(s);
  return (
    <Screen
      tone={tone}
      className="ready"
      top={<ScoreBar s={s} onMenu={onMenu} />}
      footer={
        <>
          {mine ? (
            <Button className="dark" onClick={() => dispatch({ type: 'RESUME', now: gameNow() })}>REANUDAR TURNO</Button>
          ) : (
            <Waiting>Esperando a que {giver} siga.</Waiting>
          )}
          <ChangeGiver s={s} />
          {!net && <Button kind="quiet" onClick={reset}>Empezar de cero</Button>}
        </>
      }
    >
      <p className="lead">{s.teams[s.turn!.team]}</p>
      <Title>Turno en pausa</Title>
      <Clock ms={s.remaining} total={turnMs(s.round)} />
      {mine && <p className="hint center">La palabra está tapada.{!net && ` Que ${giver} coja el móvil antes de seguir.`}</p>}
    </Screen>
  );
}

export function TurnEnd({ s, onMenu }: Props) {
  const t = s.turn!;
  const { rival, tone } = useSide(s);
  const left = wordsLeft(s);
  const points = turnPoints(t);
  const mine = isGiver(s) || isHost();
  return (
    <Screen
      tone={tone}
      top={<ScoreBar s={s} onMenu={onMenu} />}
      footer={
        mine
          ? <Button className="dark" onClick={next}>{left ? 'SIGUIENTE TURNO' : 'RESULTADOS DE LA RONDA'}</Button>
          : <Waiting>Esperando a que {playerName(s, t.playerId)} termine de revisar.</Waiting>
      }
    >
      <Title>{t.endedBy === 'time' ? '¡Tiempo!' : '¡Urna vacía!'}</Title>
      <div className={`points ${rival ? `rival-card t${t.team}` : ''}`}>
        <b><CountUp to={points} /></b>
        <p>
          <strong>{points === 1 ? 'punto' : 'puntos'} para {s.teams[t.team]}</strong>
          {t.passes === 0 ? 'Sin pasar ninguna.' : `${t.passes} ${t.passes === 1 ? 'vez pasada' : 'veces pasadas'}.`}{' '}
          {left ? `${left === 1 ? 'Queda' : 'Quedan'} ${words(left)} en la urna.` : 'No queda ninguna.'}
          {(t.bestStreak ?? 0) >= 2 && ` Mejor racha: ${t.bestStreak} seguidas.`}
        </p>
      </div>
      {t.hits.length > 0 && (
        <>
          <p className="hint">{mine ? '¿Alguna no valía? Tócala y vuelve a la urna.' : 'Palabras acertadas:'}</p>
          <ul className="hits">
            {t.hits.map((id, i) => (
              <li key={id} style={{ animationDelay: `${Math.min(i, 14) * 70}ms` }}>
                <button type="button" disabled={!mine} aria-pressed={!t.annulled.includes(id)} onClick={() => dispatch({ type: 'TOGGLE_ANNUL', wordId: id })}>
                  {wordText(s, id)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Screen>
  );
}
