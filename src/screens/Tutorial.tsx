import { type ReactNode, useState } from 'react';
import { RoundArt } from '../components/RoundArt';
import { Button, Screen } from '../components/ui';
import { Urn } from '../components/Urn';
import { MAX_PASSES, turnMs } from '../engine/engine';
import { ROUNDS } from '../engine/rounds';
import { useGhostTapGuard } from '../lib/hooks';
import { Clock } from './Play';

const SHORT = ['Descríbela hablando', 'Una única palabra como pista', 'Solo con gestos', 'Solo con sonidos'];

const PAGES: { art: ReactNode; title: string; text: ReactNode }[] = [
  {
    art: <Urn className="small" />,
    title: 'Meted palabras en la urna',
    text: 'Os repartís en equipos y cada uno escribe las suyas en secreto. Todas acaban en la misma urna.',
  },
  {
    art: <Clock ms={turnMs(0)} total={turnMs(0)} />,
    title: `${ROUNDS[0]!.seconds} segundos por turno`,
    text: (
      <>
        Una persona da pistas y su equipo adivina todas las que pueda. Cada acierto es <strong>un punto</strong>. Si una se
        resiste, podéis pasar <strong>{MAX_PASSES} veces</strong>. En la última ronda, los turnos son de <strong>{ROUNDS[3]!.seconds} segundos</strong>.
      </>
    ),
  },
  {
    art: (
      <ul className="four">
        {ROUNDS.map((r, i) => (
          <li key={r.name} className={`c${i}`}>
            <RoundArt icon={r.icon} />
            <span><strong>{r.name}</strong>{SHORT[i]}</span>
          </li>
        ))}
      </ul>
    ),
    title: 'Cuatro rondas, las mismas palabras',
    text: 'Cuando se vacía la urna, vuelven todas y cambia la forma de dar pistas. Acordaos de las que van saliendo.',
  },
];

/** Cómo se juega, en tres pantallas. */
export function Tutorial({ onClose, onPlay }: { onClose: () => void; onPlay: () => void }) {
  const [page, setPage] = useState(0);
  const guard = useGhostTapGuard(String(page), 350);
  const { art, title, text } = PAGES[page]!;
  const last = page === PAGES.length - 1;
  return (
    <div className="frame" onClickCapture={guard}>
      <Screen
        className="tutorial"
        top={
          <header className="setup-top">
            <Button kind="icon" aria-label="Volver" onClick={() => (page ? setPage(page - 1) : onClose())}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" /></svg>
            </Button>
            <div className="steps" role="img" aria-label={`Paso ${page + 1} de ${PAGES.length}`}>
              {PAGES.map((p, i) => <i key={p.title} className={i <= page ? 'on' : ''} />)}
            </div>
            <Button kind="quiet" className="reset" onClick={onClose}>Cerrar</Button>
          </header>
        }
        footer={last ? <Button onClick={onPlay}>JUGAR</Button> : <Button onClick={() => setPage(page + 1)}>SIGUIENTE</Button>}
      >
        <div className="lesson" key={page}>
          {art}
          <h1 tabIndex={-1}>{title}</h1>
          <p>{text}</p>
        </div>
      </Screen>
    </div>
  );
}
