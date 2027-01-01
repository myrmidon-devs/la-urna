import { type FormEvent, useEffect, useState } from 'react';
import { Button, Screen, SetupTop, Title } from '../components/ui';
import { Urn } from '../components/Urn';
import {
  checkPlayers, checkWords, freshSamples, isDone, MAX_NAME_LENGTH, MAX_WORD_LENGTH, playerName, recommendedWords, type WordError, wordsEach,
} from '../engine/engine';
import type { GameState } from '../engine/types';
import { useDraft } from '../lib/hooks';
import { dispatch } from '../lib/store';
import { AWAY_MS, hostGame, isHost, joinGame, type Net, type Problem, useNet } from '../net/session';
import { canPlayOnline, cleanCode, CODE_LENGTH, WEB } from '../net/transport';
import { hostName, Waiting } from './Play';
import { Amount, MESSAGES, NUMBERS, ORDINALS, useAmount } from './Setup';

/** Nueva partida: un móvil para todos o cada uno con el suyo. */
export function HowToPlay({ onOne, onMany, onBack }: { onOne: () => void; onMany: () => void; onBack: () => void }) {
  const many = (
    <>
      <svg viewBox="0 0 60 60" aria-hidden="true"><path d="M7 14h15a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4zM12 45h5M38 14h15a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H38a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4zM43 45h5M22 6q8-5 16 0" /></svg>
      <span>
        <strong>Cada uno con el suyo</strong>
        {canPlayOnline() ? 'Creas la partida y los demás entran con un código.' : 'Con un código. Se juega en la web: toca para abrirla.'}
      </span>
    </>
  );
  return (
    <Screen top={<Back onBack={onBack} />}>
      <Title>¿Cómo vais a jugar?</Title>
      <button type="button" className="mode t0" onClick={onOne}>
        <svg viewBox="0 0 60 60" aria-hidden="true"><path d="M19 4h22a5 5 0 0 1 5 5v42a5 5 0 0 1-5 5H19a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5zM26 48h8" /></svg>
        <span><strong>Con un solo móvil</strong>Os lo vais pasando. No hace falta conexión.</span>
      </button>
      {canPlayOnline()
        ? <button type="button" className="mode t1" onClick={onMany}>{many}</button>
        : <a className="mode t1" href={WEB} target="_blank" rel="noopener">{many}</a>}
    </Screen>
  );
}

const Back = ({ onBack }: { onBack: () => void }) => (
  <header className="setup-top">
    <Button kind="icon" aria-label="Volver" onClick={onBack}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" /></svg>
    </Button>
  </header>
);

/** Nombre, y código si es para unirse. */
export function Enter({ mode, code: given = '', onBack, onDone }: { mode: 'host' | 'join'; code?: string; onBack: () => void; onDone: () => void }) {
  const [name, setName] = useDraft('mi-nombre', () => '');
  const [code, setCode] = useState(cleanCode(given));
  const [error, setError] = useState('');
  const join = mode === 'join';
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (join && code.length < CODE_LENGTH) return setError(`El código tiene ${CODE_LENGTH} letras o números.`);
    if (!name.trim()) return setError('Escribe tu nombre.');
    if (join) joinGame(code, name.trim());
    else hostGame(name.trim());
    onDone();
  };
  return (
    <Screen
      top={<Back onBack={onBack} />}
      footer={
        <>
          <p className="error" role="alert">{error}</p>
          <Button type="submit" form="enter">{join ? 'UNIRME' : 'CREAR PARTIDA'}</Button>
        </>
      }
    >
      <Title>{join ? 'Únete a la partida' : '¿Cómo te llamas?'}</Title>
      <form id="enter" className="enter" onSubmit={submit}>
        {join && (
          <label htmlFor="join-code">
            Código
            <input
              id="join-code" className="code-input" value={code} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              placeholder="ABCDE"
              onChange={(e) => { setError(''); setCode(cleanCode(e.target.value)); }}
            />
          </label>
        )}
        <label htmlFor="join-name">
          Tu nombre
          <input
            id="join-name" value={name} maxLength={MAX_NAME_LENGTH} autoComplete="off"
            onChange={(e) => { setError(''); setName(e.target.value); }}
          />
        </label>
      </form>
      {!join && <p className="hint">Tu móvil lleva la partida: déjalo encendido y con la app abierta mientras jugáis.</p>}
    </Screen>
  );
}

const PROBLEMS: Record<Problem, [string, string]> = {
  started: ['Ya han empezado', 'Esta partida está en marcha. Pide que te unan en la próxima.'],
  full: ['No cabe nadie más', 'La partida ya tiene el máximo de jugadores.'],
  removed: ['Ya no estás en la partida', 'Quien la creó te ha quitado. Puedes volver a entrar con el código.'],
  closed: ['La partida se ha cerrado', 'Quien la creó ha terminado. Podéis empezar otra cuando queráis.'],
  nobody: ['No encuentro esa partida', 'Comprueba el código y que el móvil que la creó siga con la app abierta.'],
};

/** Mientras un invitado no está dentro. */
export function Joining({ net, onLeave }: { net: Net; onLeave: () => void }) {
  const [title, text] = net.problem
    ? PROBLEMS[net.problem]
    : net.status === 'failed'
      ? ['No hay conexión', 'No se puede conectar con la partida. Revisa tu conexión; lo sigo intentando.']
      : ['Entrando…', `Buscando la partida ${net.code}.`];
  return (
    <Screen footer={<Button kind="pass" onClick={onLeave}>{net.problem ? 'VOLVER' : 'CANCELAR'}</Button>}>
      <Urn className="small" slips={net.problem ? 0 : 5} />
      <Title>{title}</Title>
      <p className="hint center" role="status">{text}</p>
    </Screen>
  );
}

const Code = ({ code }: { code: string }) => {
  const [copied, setCopied] = useState(false);
  const web = /^https?:$/.test(location.protocol); // en la APK no hay enlace que copiar
  const link = `${location.origin}${location.pathname}#${code}`;
  return (
    <div className="code">
      <span>Código de la partida</span>
      <strong aria-label={[...code].join(' ')}>{code}</strong>
      {web && (
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => {})}
        >
          {copied ? 'Enlace copiado' : 'Copiar enlace para invitar'}
        </button>
      )}
    </div>
  );
};

/** Obliga a repintar cada poco para refrescar quién sigue conectado. */
function useClock(ms: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export function Lobby({ s }: { s: GameState }) {
  const net = useNet()!;
  const now = useClock(5000);
  const host = isHost();
  const [chosen, setChosen] = useAmount(s);
  const [error, setError] = useState('');
  const me = s.players.find((p) => p.id === net.me);
  const away = (id: string) => host && id !== net.me && now - (net.seen[id] ?? 0) > AWAY_MS;
  const start = () => {
    const problem = checkPlayers(s.players, s.teams.length);
    if (problem) setError(problem);
    else dispatch({ type: 'START_WORDS', wordsPerPlayer: chosen ?? recommendedWords(s.players.length) });
  };
  return (
    <Screen
      top={<SetupTop step={2} onBack={host ? () => dispatch({ type: 'BACK' }) : undefined} />}
      footer={
        host ? (
          <>
            <p className="error" role="alert">{error}</p>
            <Button onClick={start}>YA ESTAMOS TODOS ({s.players.length})</Button>
          </>
        ) : (
          <Waiting>Cuando estéis todos, {hostName(s)} empieza.</Waiting>
        )
      }
    >
      <h1 className="sr" tabIndex={-1}>Sala de espera</h1>
      <Code code={net.code} />
      <div className="lobby">
        {s.teams.map((name, t) => (
          <section key={t} className={`t${t}`}>
            <h2>{name}</h2>
            <ul>
              {s.players.filter((p) => p.team === t).map((p) => (
                <li key={p.id} className={away(p.id) ? 'away' : ''}>
                  <span>{p.name}{p.id === net.me && ' (tú)'}{away(p.id) && ' · sin conexión'}</span>
                  {host && p.id !== net.me && (
                    <button type="button" aria-label={`Quitar a ${p.name}`} onClick={() => dispatch({ type: 'LEAVE', playerId: p.id })}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {me && me.team !== t && (
              <button type="button" className="move" onClick={() => { setError(''); dispatch({ type: 'SET_TEAM', playerId: net.me, team: t }); }}>
                Me cambio aquí
              </button>
            )}
          </section>
        ))}
      </div>
      {host && <Amount s={s} players={s.players.length} chosen={chosen} onChoose={setChosen} />}
    </Screen>
  );
}

/** Todos escriben a la vez, cada uno en su móvil. */
export function OnlineWords({ s }: { s: GameState }) {
  const net = useNet()!;
  const host = isHost();
  const n = wordsEach(s);
  const mine = isDone(s, net.me);
  const [texts, setTexts] = useState<string[]>(() => Array(n).fill(''));
  const [local, setLocal] = useState<(WordError | null)[]>([]);
  const [sent, setSent] = useState<string | null>(null);
  const key = texts.join('\n');
  // Los errores de quien creó la partida valen para lo que se envió, no para lo que se corrija después.
  const errors = sent === key && net.wordErrors?.some(Boolean) ? net.wordErrors : local;
  const waiting = sent === key && !mine && !errors.some(Boolean);

  const set = (i: number, v: string) => {
    setLocal([]);
    setSent(null);
    setTexts(texts.map((t, k) => (k === i ? v : t)));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Un invitado no conoce las palabras de los demás: si alguna se repite, se lo dice quien creó la partida.
    const found = checkWords(s, net.me, texts);
    setLocal(found);
    if (found.some(Boolean)) return;
    setSent(key);
    dispatch({ type: 'SUBMIT_WORDS', playerId: net.me, texts });
  };

  if (!mine)
    return (
      <Screen
        top={<SetupTop step={3} onBack={host ? () => dispatch({ type: 'BACK' }) : undefined} />}
        footer={<Button type="submit" form="words" disabled={waiting}>{waiting ? 'ENVIANDO…' : 'A LA URNA'}</Button>}
      >
        <Title>{playerName(s, net.me)}, {n === 1 ? 'tu palabra' : `tus ${NUMBERS[n]} palabras`}</Title>
        <p className="hint">Que no mire nadie. Una vez en la urna no se {n === 1 ? 'puede' : 'pueden'} ver ni cambiar.</p>
        <form id="words" className="word-form" onSubmit={submit}>
          {texts.map((text, i) => (
            <div key={i} className="paper">
              <label htmlFor={`word-${i}`}>{n === 1 ? 'Tu palabra' : `${ORDINALS[i]} palabra`}</label>
              <input
                id={`word-${i}`} value={text} maxLength={MAX_WORD_LENGTH} autoComplete="off" autoCapitalize="sentences"
                aria-invalid={!!errors[i]} aria-describedby={`word-${i}-error`}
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

  const done = s.players.filter((p) => isDone(s, p.id)).length;
  const total = s.players.length;
  const all = done === total;
  return (
    <Screen
      top={<SetupTop step={4} />}
      footer={
        host ? (
          <Button disabled={!all} onClick={() => dispatch({ type: 'START_GAME' })}>{all ? 'MEZCLAR Y EMPEZAR' : `FALTAN ${total - done}`}</Button>
        ) : (
          <Waiting>{all ? `${hostName(s)} está a punto de empezar.` : 'Tus palabras ya están dentro.'}</Waiting>
        )
      }
    >
      <Urn className="small" slips={Math.ceil((done / total) * 5)} />
      <Title>{all ? '¡La urna está llena!' : 'Esperando a los demás'}</Title>
      <div className="progress"><i style={{ width: `${(done / total) * 100}%` }} /></div>
      <ul className="who">
        {s.players.map((p) => (
          <li key={p.id}>
            <span className={isDone(s, p.id) ? 'done' : ''}>
              {p.name}
              {isDone(s, p.id) && <svg viewBox="0 0 24 24" role="img" aria-label="Listo"><path d="m5 13 5 5 9-12" /></svg>}
            </span>
            {host && !isDone(s, p.id) && !checkPlayers(s.players.filter((x) => x !== p), s.teams.length) && (
              <button type="button" onClick={() => dispatch({ type: 'LEAVE', playerId: p.id })}>Seguir sin {p.name}</button>
            )}
          </li>
        ))}
      </ul>
    </Screen>
  );
}
