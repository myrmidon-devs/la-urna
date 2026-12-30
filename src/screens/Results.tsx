import type { CSSProperties } from 'react';
import { CountUp } from '../components/CountUp';
import { ScoreBar } from '../components/ScoreBar';
import { Button, Screen, Title } from '../components/ui';
import { Urn } from '../components/Urn';
import { compensated, leaders, playerName, score, SHORT_TURN_WORDS, TOTAL_ROUNDS, turnPoints } from '../engine/engine';
import { ROUNDS } from '../engine/rounds';
import type { GameState } from '../engine/types';
import { dispatch } from '../lib/store';
import { isHost } from '../net/session';
import { hostName, Waiting, words } from './Play';

/** Barras enfrentadas de una ronda. */
function RoundBars({ s, round }: { s: GameState; round: number }) {
  return (
    <div className="bars">
      <h3>{ROUNDS[round]!.name}</h3>
      {s.teams.map((_, t) => (
        <div key={t} className={`t${t}`}>
          <i style={{ width: `${(score(s, t, round) / s.words.length) * 100}%` }} />
          <b>{score(s, t, round)}</b>
        </div>
      ))}
    </div>
  );
}

/** Con dos equipos, cara a cara; con más, clasificación de mayor a menor. */
function Totals({ s }: { s: GameState }) {
  const order = s.teams.map((name, t) => ({ name, t, points: score(s, t) }));
  const many = order.length > 2;
  if (many) order.sort((x, y) => y.points - x.points);
  return (
    <div className={`totals ${many ? 'many' : ''}`}>
      {order.map(({ name, t, points }) => (
        <div key={t} className={`t${t}`}>
          <span>{name}</span>
          <b><CountUp to={points} /></b>
          <small>{words(points)} {points === 1 ? 'acertada' : 'acertadas'}</small>
        </div>
      ))}
    </div>
  );
}

const join = (names: string[]) => new Intl.ListFormat('es').format(names);

export function RoundEnd({ s, onMenu }: { s: GameState; onMenu: () => void }) {
  const top = leaders(s, s.round);
  const last = s.round + 1 === TOTAL_ROUNDS;
  const again = last ? null : compensated(s);
  return (
    <Screen
      tone={`r${s.round}`}
      top={<ScoreBar s={s} onMenu={onMenu} />}
      footer={
        isHost()
          ? <Button className="dark" onClick={() => dispatch({ type: 'NEXT' })}>{last ? 'VER EL RESULTADO FINAL' : `IR A LA RONDA ${s.round + 2}`}</Button>
          : <Waiting>Esperando a {hostName(s)}.</Waiting>
      }
    >
      <Title>{top.length > 1 ? 'Ronda empatada' : `Ronda para ${s.teams[top[0]!]}`}</Title>
      <Totals s={s} />
      {again && (
        <p className={`again t${again.team}`}>
          <strong>{playerName(s, again.playerId)} empieza la próxima ronda.</strong>
          {again.hits.length <= SHORT_TURN_WORDS ? `Solo le quedaba${again.hits.length === 1 ? '' : 'n'} ${words(again.hits.length)}` : 'Su turno duró muy poco'}, así que {s.teams[again.team]} repite turno.
        </p>
      )}
      <section className="card">
        <h2>Puntos por ronda</h2>
        {ROUNDS.slice(0, s.round + 1).map((_, i) => <RoundBars key={i} s={s} round={i} />)}
      </section>
      {!last && <p className="hint">Siguiente: {ROUNDS[s.round + 1]!.name}. Todas las palabras vuelven a la urna.</p>}
    </Screen>
  );
}

const CONFETTI = Array.from({ length: 26 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  '--d': `${(i % 9) * 0.35}s`,
  '--t': `${3.4 + (i % 5) * 0.5}s`,
  background: ['#ffd23f', '#fffaf2', '#ff5b3e', '#58b7ff'][i % 4],
}) as CSSProperties);

export function Final({ s, onHome }: { s: GameState; onHome: () => void }) {
  const top = leaders(s);
  const tie = top.length > 1;
  const many = s.teams.length > 2;
  const [first = 0, second = 0] = s.teams.map((_, t) => score(s, t)).sort((x, y) => y - x);
  const best = [...s.history].sort((x, y) => turnPoints(y) - turnPoints(x))[0];
  return (
    <Screen
      className="final"
      footer={
        <>
          {isHost()
            ? <Button onClick={() => dispatch({ type: 'REMATCH' })}>REVANCHA CON PALABRAS NUEVAS</Button>
            : <Waiting>Si {hostName(s)} pide la revancha, seguís jugando aquí.</Waiting>}
          <Button kind="quiet" onClick={onHome}>Volver al inicio</Button>
        </>
      }
    >
      <div className="confetti" aria-hidden="true">{CONFETTI.map((c, i) => <i key={i} style={c} />)}</div>
      <Urn className="small" />
      <Title>{!tie
        ? `¡Victoria para ${s.teams[top[0]!]}!`
        : top.length === s.teams.length
          ? '¡Empate!'
          : `¡Empate entre ${join(top.map((t) => s.teams[t]!))}!`}</Title>
      <p className="goal center">
        {tie
          ? 'Cuatro rondas y nadie cede. Esto pide revancha.'
          : first - second <= 2
            ? `Por los pelos. ${many ? 'Los demás exigirán' : 'El otro equipo exigirá'} el VAR.`
            : 'Victoria sin discusión. A la próxima ronda invitan los otros.'}
      </p>
      <Totals s={s} />
      <section className="card">
        <h2>Puntos por ronda</h2>
        {ROUNDS.map((_, i) => <RoundBars key={i} s={s} round={i} />)}
      </section>
      {best && turnPoints(best) > 0 && (
        <p className="hint center">
          Mejor turno: {playerName(s, best.playerId)}, {words(turnPoints(best))} en «{ROUNDS[best.round]!.name}».
        </p>
      )}
    </Screen>
  );
}
