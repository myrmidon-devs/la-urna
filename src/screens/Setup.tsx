import { type FormEvent, useContext, useState } from 'react';
import { Button, ResetContext, Screen, SetupTop, Title } from '../components/ui';
import { Urn } from '../components/Urn';
import {
  checkPlayers, checkTeams, checkWords, fitTeams, freshSamples, isDone, MAX_PLAYERS, MAX_TEAMS, MAX_WORD_LENGTH,
  MAX_WORDS_PER_PLAYER, MIN_PER_TEAM, MIN_TEAMS, playerName, recommendedWords, type WordError, wordsEach,
} from '../engine/engine';
import type { GameState, Player, TeamIndex } from '../engine/types';
import { useDraft } from '../lib/hooks';
import { dispatch } from '../lib/store';

const back = () => dispatch({ type: 'BACK' });

interface StepperProps {
  value: number;
  min: number;
  max: number;
  /** Etiquetas para lectores de pantalla: qué se cuenta, y los botones de quitar y añadir. */
  label: string;
  less: string;
  more: string;
  onLess: () => void;
  onMore: () => void;
}

const Stepper = ({ value, min, max, label, less, more, onLess, onMore }: StepperProps) => (
  <div className="stepper">
    <Button kind="icon" aria-label={less} disabled={value <= min} onClick={onLess}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
    </Button>
    <output aria-label={label}>{value}</output>
    <Button kind="icon" aria-label={more} disabled={value >= max} onClick={onMore}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M12 5v14" /></svg>
    </Button>
  </div>
);

const TEAM_IDEAS = ['Los Croquetas', 'Las Verbenas', 'Los Sin Siesta', 'Las Palmeras'];

export function Teams({ s }: { s: GameState }) {
  const reset = useContext(ResetContext);
  const [names, setNames] = useDraft<string[]>('equipos', () => s.teams);
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = checkTeams(names);
    if (problem) setError(problem);
    else dispatch({ type: 'SET_TEAMS', names });
  };
  const change = (next: string[]) => {
    setError('');
    setNames(next);
  };
  return (
    <Screen
      top={<SetupTop step={1} onBack={s.hostId ? reset : back} />}
      footer={
        <>
          <p className="error" role="alert">{error}</p>
          <Button type="submit" form="teams">SIGUIENTE</Button>
        </>
      }
    >
      <Title>¿Cuántos equipos sois?</Title>
      <Stepper
        value={names.length} min={MIN_TEAMS} max={MAX_TEAMS}
        label="Número de equipos" less="Quitar el último equipo" more="Añadir equipo"
        onLess={() => change(names.slice(0, -1))} onMore={() => change([...names, ''])}
      />
      <form id="teams" className="team-form" onSubmit={submit}>
        {names.map((name, i) => (
          <label key={i} className={`t${i}`} htmlFor={`team-${i}`}>
            Equipo {i + 1}
            <input
              id={`team-${i}`}
              value={name}
              maxLength={18}
              autoComplete="off"
              placeholder={TEAM_IDEAS[i]}
              onChange={(e) => change(names.map((n, k) => (k === i ? e.target.value : n)))}
            />
          </label>
        ))}
      </form>
    </Screen>
  );
}

const newPlayer = (team: TeamIndex): Player => ({
  id: `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
  name: '',
  team,
});

export const NUMBERS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco'];
export const ORDINALS = ['Primera', 'Segunda', 'Tercera', 'Cuarta', 'Quinta'];
const plural = (n: number) => (n === 1 ? 'palabra' : 'palabras');

/** null = seguir la recomendación, que cambia sola con el número de jugadores. */
export const useAmount = (s: GameState) =>
  useDraft<number | null>('cantidad', () =>
    s.players.length > 1 && s.words.length > 0 && wordsEach(s) !== recommendedWords(s.players.length) ? wordsEach(s) : null,
  );

interface AmountProps {
  s: GameState;
  players: number;
  chosen: number | null;
  onChoose: (n: number | null) => void;
}

export function Amount({ s, players, chosen, onChoose }: AmountProps) {
  const advice = recommendedWords(players);
  const each = chosen ?? advice;
  const pick = (n: number) => onChoose(n === advice ? null : n);
  return (
    <section className="amount" aria-label="Palabras por persona">
      <h2>Palabras por persona</h2>
      <Stepper
        value={each} min={1} max={MAX_WORDS_PER_PLAYER}
        label="Palabras por persona" less="Menos palabras" more="Más palabras"
        onLess={() => pick(each - 1)} onMore={() => pick(each + 1)}
      />
      <p>
        Para {players} {players === 1 ? 'jugador' : 'jugadores'} recomendamos <strong>{advice} {plural(advice)}</strong> cada uno.{' '}
        Con {each} habrá {players * each} en la urna.
      </p>
      {each !== advice && <button type="button" onClick={() => onChoose(null)}>Usar la recomendación</button>}
      {s.words.length > 0 && each !== wordsEach(s) && (
        <p className="error">Si cambiáis el número, habrá que volver a escribir todas las palabras.</p>
      )}
    </section>
  );
}

export function Players({ s }: { s: GameState }) {
  const teams = s.teams.length;
  const min = teams * MIN_PER_TEAM;
  const [list, setList] = useDraft<Player[]>(
    'jugadores',
    () => (s.players.length ? s.players : Array.from({ length: Math.max(6, min) }, (_, i) => newPlayer(i % teams))),
    // Si ha cambiado el número de equipos: jugadores suficientes y repartidos entre todos.
    (saved) => fitTeams([...saved, ...Array.from({ length: Math.max(0, min - saved.length) }, () => newPlayer(teams))], teams),
  );
  const [chosen, setChosen] = useAmount(s);
  const each = chosen ?? recommendedWords(list.length);
  const [error, setError] = useState('');
  const change = (next: Player[]) => {
    setError('');
    setList(next);
  };
  const patch = (id: string, p: Partial<Player>) => change(list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const add = () => {
    const sizes = s.teams.map((_, t) => list.filter((p) => p.team === t).length);
    change([...list, newPlayer(sizes.indexOf(Math.min(...sizes)))]);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = checkPlayers(list, teams);
    if (problem) setError(problem);
    else dispatch({ type: 'SET_PLAYERS', players: list, wordsPerPlayer: each });
  };
  return (
    <Screen
      top={<SetupTop step={2} onBack={back} />}
      footer={
        <>
          <p className="error" role="alert">{error}</p>
          <Button type="submit" form="players">SIGUIENTE</Button>
        </>
      }
    >
      <Title>¿Cuántos sois?</Title>
      <Stepper
        value={list.length} min={min} max={MAX_PLAYERS}
        label="Número de jugadores" less="Quitar el último jugador" more="Añadir jugador"
        onLess={() => change(list.slice(0, -1))} onMore={add}
      />
      <Amount s={s} players={list.length} chosen={chosen} onChoose={setChosen} />
      <p className="hint">Escribid los nombres y tocad el equipo para cambiarlo.</p>
      <form id="players" className="players" onSubmit={submit}>
        {list.map((p, i) => (
          <div key={p.id} className="player">
            <input
              id={`player-${p.id}`}
              aria-label={`Nombre del jugador ${i + 1}`}
              placeholder={`Jugador ${i + 1}`}
              value={p.name}
              maxLength={16}
              autoComplete="off"
              onChange={(e) => patch(p.id, { name: e.target.value })}
            />
            <button
              type="button"
              className={`team-tag t${p.team}`}
              aria-label={`Equipo: ${s.teams[p.team]}. Cambiar`}
              onClick={() => patch(p.id, { team: (p.team + 1) % teams })}
            >
              {s.teams[p.team]}
            </button>
          </div>
        ))}
      </form>
    </Screen>
  );
}

export const Words = ({ s }: { s: GameState }) =>
  s.writerOpen && s.writerId ? <WordForm key={s.writerId} s={s} playerId={s.writerId} /> : <PassPhone s={s} />;

/** Entre jugador y jugador: nadie ve las palabras del anterior. */
function PassPhone({ s }: { s: GameState }) {
  const done = s.players.filter((p) => isDone(s, p.id)).length;
  const total = s.players.length;
  const target = total * wordsEach(s);
  const all = done === total;
  const writer = s.writerId ? playerName(s, s.writerId) : '';
  return (
    <Screen
      top={<SetupTop step={3} onBack={back} />}
      footer={
        <>
          {writer && <Button onClick={() => dispatch({ type: 'OPEN_WRITER' })}>SOY {writer.toLocaleUpperCase('es')}</Button>}
          {all && <Button kind={writer ? 'pass' : 'primary'} onClick={() => dispatch({ type: 'GO_SUMMARY' })}>VER RESUMEN</Button>}
        </>
      }
    >
      <Urn className="small" slips={Math.ceil((done / total) * 5)} />
      <Title>{writer ? `Pásale el móvil a ${writer}` : '¡La urna está llena!'}</Title>
      <p className="hint center">
        {s.words.length} de {target} palabras en la urna.{' '}
        {all ? 'Ya nadie puede verlas ni cambiarlas.' : `Faltan ${total - done} ${total - done === 1 ? 'jugador' : 'jugadores'}.`}
      </p>
      <div className="progress"><i style={{ width: `${(s.words.length / target) * 100}%` }} /></div>
      <ul className="who">
        {s.players.map((p) => (
          <li key={p.id}>
            {isDone(s, p.id) ? (
              <span className="done">
                {p.name}
                <svg viewBox="0 0 24 24" role="img" aria-label="Listo"><path d="m5 13 5 5 9-12" /></svg>
              </span>
            ) : (
              <button
                type="button"
                aria-pressed={p.id === s.writerId}
                onClick={() => dispatch({ type: 'SELECT_WRITER', playerId: p.id })}
              >
                {p.name}
              </button>
            )}
          </li>
        ))}
      </ul>
    </Screen>
  );
}

export const MESSAGES: Record<WordError, string> = {
  empty: 'Falta esta palabra.',
  repeated: 'Esta ya la has escrito.',
  taken: 'Esa ya está en la urna. Piensa otra.',
};

/** Lo escrito no se guarda en ningún sitio hasta pulsar A LA URNA; al salir se borra. */
function WordForm({ s, playerId }: { s: GameState; playerId: string }) {
  const n = wordsEach(s);
  const [texts, setTexts] = useState<string[]>(() => Array(n).fill(''));
  const [errors, setErrors] = useState<(WordError | null)[]>([]);
  const set = (i: number, v: string) => {
    setErrors([]);
    setTexts(texts.map((t, k) => (k === i ? v : t)));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const found = checkWords(s, playerId, texts);
    setErrors(found);
    if (found.some(Boolean)) return;
    dispatch({ type: 'SAVE_WORDS', playerId, texts });
  };
  return (
    <Screen
      top={<SetupTop step={3} onBack={() => dispatch({ type: 'CLOSE_WRITER' })} />}
      footer={<Button type="submit" form="words">A LA URNA</Button>}
    >
      <Title>{playerName(s, playerId)}, {n === 1 ? 'tu palabra' : `tus ${NUMBERS[n]} palabras`}</Title>
      <p className="hint">{n === 1
          ? 'Que no mire nadie. Repásala bien: una vez en la urna no se puede ver ni cambiar.'
          : 'Que no mire nadie. Repásalas bien: una vez en la urna no se pueden ver ni cambiar.'}</p>
      <form id="words" className="word-form" onSubmit={submit}>
        {texts.map((text, i) => (
          <div key={i} className="paper">
            <label htmlFor={`word-${i}`}>{n === 1 ? 'Tu palabra' : `${ORDINALS[i]} palabra`}</label>
            <input
              id={`word-${i}`}
              value={text}
              maxLength={MAX_WORD_LENGTH}
              autoComplete="off"
              autoCapitalize="sentences"
              aria-invalid={!!errors[i]}
              aria-describedby={`word-${i}-error`}
              onChange={(e) => set(i, e.target.value)}
            />
            <div className="row">
              <span id={`word-${i}-error`} role="alert">{errors[i] ? MESSAGES[errors[i]!] : ''}</span>
              <button type="button" onClick={() => set(i, freshSamples(s, texts)[0] ?? text)}>Sugerir una</button>
            </div>
          </div>
        ))}
      </form>
    </Screen>
  );
}

export function Summary({ s }: { s: GameState }) {
  const n = wordsEach(s);
  const amount = NUMBERS[n]!;
  return (
    <Screen
      top={<SetupTop step={4} onBack={back} />}
      footer={<Button onClick={() => dispatch({ type: 'START_GAME' })}>MEZCLAR Y EMPEZAR</Button>}
    >
      <Title>{s.words.length} palabras en la urna</Title>
      <p className="hint">
        {amount[0]!.toUpperCase() + amount.slice(1)} de cada jugador, {n === 1 ? 'doblada' : 'dobladas'} para que nadie haga trampas. Se verán al salir en la partida.
      </p>
      <ul className="slips">
        {s.players.map((p) => <li key={p.id}>{p.name}<span className="sr">: {amount} {n === 1 ? 'palabra oculta' : 'palabras ocultas'}</span></li>)}
      </ul>
    </Screen>
  );
}
