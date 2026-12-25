import { Button } from '../components/ui';
import { Urn } from '../components/Urn';

interface Props {
  canContinue: boolean;
  onContinue: () => void;
  onNew: () => void;
  onDemo: () => void;
  onSound: () => void;
}

export function Welcome({ canContinue, onContinue, onNew, onDemo, onSound }: Props) {
  return (
    <main className="screen welcome">
      <div className="poster">
        <h1>LA URNA</h1>
        <p>Vuestras palabras, vuestros equipos y cuatro rondas cada vez más absurdas.</p>
        <Urn />
      </div>
      <footer>
        <div className="column">
          {canContinue && <Button onClick={onContinue}>CONTINUAR PARTIDA</Button>}
          <Button kind={canContinue ? 'pass' : 'primary'} onClick={onNew}>{canContinue ? 'EMPEZAR DE CERO' : 'NUEVA PARTIDA'}</Button>
          <div className="links">
            <Button kind="quiet" onClick={onDemo}>Partida de ejemplo</Button>
            <Button kind="quiet" onClick={onSound}>Probar sonido</Button>
          </div>
        </div>
      </footer>
    </main>
  );
}
