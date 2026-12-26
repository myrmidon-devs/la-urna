import { useRef, useState } from 'react';
import { loadDev, saveDev } from '../lib/storage';
import { Button } from './ui';

declare const __VERSION__: string;
const TAPS = 5;

/** Versión del juego. Tocándola cinco veces aparece el modo desarrollador. */
export function Developer({ onFreshStart }: { onFreshStart: () => void }) {
  const [on, setOn] = useState(loadDev);
  const taps = useRef(0);
  const toggle = (value: boolean) => {
    taps.current = 0;
    saveDev(value);
    setOn(value);
  };
  return (
    <div className="dev">
      {on && (
        <>
          <h3>Modo desarrollador</h3>
          <Button kind="pass" onClick={onFreshStart}>Iniciar como nuevo</Button>
          <p>Borra todo lo guardado en este móvil y abre el juego como la primera vez, con el vídeo.</p>
          <Button kind="quiet" onClick={() => toggle(false)}>Ocultar el modo desarrollador</Button>
        </>
      )}
      <button type="button" className="version" onClick={() => !on && ++taps.current >= TAPS && toggle(true)}>
        Versión {__VERSION__}
      </button>
    </div>
  );
}
