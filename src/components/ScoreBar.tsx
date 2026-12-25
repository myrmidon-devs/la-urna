import { score } from '../engine/engine';
import type { GameState } from '../engine/types';
import { Button } from './ui';

/** Marcador siempre visible durante la partida. */
export function ScoreBar({ s, seconds, bump = 0, onMenu }: { s: GameState; seconds?: number; bump?: number; onMenu: () => void }) {
  const left = seconds ?? Math.ceil(s.remaining / 1000);
  return (
    <header className="scorebar">
      <div className="teams">
        <div className="pills" data-n={s.teams.length}>
          {s.teams.map((name, t) => (
            <div key={t} className={`team t${t} ${s.turn?.team === t ? 'active' : ''}`}>
              <span>{name}</span>
              {/* La clave cambia con cada acierto para repetir el salto del marcador. */}
              <b key={bump} className={bump && s.turn?.team === t ? 'bump' : ''}>{score(s, t)}</b>
            </div>
          ))}
        </div>
        <Button kind="icon" aria-label="Menú de la partida" onClick={onMenu}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </Button>
      </div>
      <p>
        <span>Ronda {s.round + 1} de 4</span>
        {s.turn && <span>Turno {s.turn.number}</span>}
        {s.turn && <span>{left} s</span>}
      </p>
    </header>
  );
}
