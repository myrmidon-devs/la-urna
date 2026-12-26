import { type ButtonHTMLAttributes, createContext, type ReactNode, useContext, useEffect, useRef } from 'react';
import { unlockAudio } from '../lib/audio';
import { isHost } from '../net/session';

type Kind = 'primary' | 'hit' | 'pass' | 'quiet' | 'icon';

export function Button({ kind = 'primary', className = '', onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind }) {
  return (
    <button
      type="button"
      {...rest}
      className={`btn ${kind} ${className}`}
      // Mantener pulsado Intro o espacio no debe repetir la acción.
      onKeyDown={(e) => e.repeat && e.preventDefault()}
      onClick={(e) => {
        unlockAudio();
        onClick?.(e);
      }}
    />
  );
}

interface ScreenProps {
  tone?: string;
  top?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Estructura común: cabecera fija, contenido con scroll y acciones siempre a mano. */
export function Screen({ tone = 'wine', top, footer, className = '', children }: ScreenProps) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => ref.current?.querySelector('h1')?.focus({ preventScroll: true }), []);
  return (
    <main ref={ref} className={`screen tone-${tone} ${className}`}>
      {top}
      <div className="body">
        <div className="column">{children}</div>
      </div>
      {footer && (
        <footer>
          <div className="column">{footer}</div>
        </footer>
      )}
    </main>
  );
}

export const Title = ({ children }: { children: ReactNode }) => <h1 tabIndex={-1}>{children}</h1>;

/** Abre el diálogo de empezar de cero desde cualquier pantalla. */
export const ResetContext = createContext<() => void>(() => {});

export const SettingsContext = createContext<() => void>(() => {});

export function SetupTop({ step, onBack }: { step: number; onBack?: () => void }) {
  const reset = useContext(ResetContext);
  const settings = useContext(SettingsContext);
  return (
    <header className="setup-top">
      {onBack && (
        <Button kind="icon" aria-label="Volver" onClick={onBack}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" /></svg>
        </Button>
      )}
      <div className="steps" role="img" aria-label={`Paso ${step} de 4`}>
        {[1, 2, 3, 4].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}
      </div>
      <Button kind="quiet" className="reset" onClick={reset}>{isHost() ? 'Empezar de cero' : 'Salir'}</Button>
      <Button kind="icon" aria-label="Ajustes de sonido" onClick={settings}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9q2.5 3 0 6M18.8 6.5q4.6 5.5 0 11" /></svg>
      </Button>
    </header>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}
