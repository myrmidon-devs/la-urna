import { MAX_PASSES } from '../engine/engine';
import type { RoundInfo } from '../engine/rounds';

export function Rules({ r }: { r: RoundInfo }) {
  return (
    <div className="rules">
      <div>
        <h2>Vale, en turnos de {r.seconds} segundos</h2>
        <ul className="yes">
          {r.yes.map((x) => <li key={x}>{x}</li>)}
          <li>Pasar, como mucho, <strong>{MAX_PASSES} veces por turno</strong></li>
        </ul>
      </div>
      <div>
        <h2>No vale</h2>
        <ul className="no">{r.no.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
      <div className="example">
        <h2>Ejemplo: {r.example.word}</h2>
        <p>{r.example.good}{r.example.bad && <> vale. {r.example.bad} no.</>}</p>
      </div>
    </div>
  );
}
