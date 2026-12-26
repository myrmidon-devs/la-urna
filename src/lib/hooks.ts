import { type MouseEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadDraft, saveDraft } from './storage';
import { gameNow } from './store';

/** useState que sobrevive a una recarga, para formularios a medio rellenar. */
export function useDraft<T>(key: string, initial: () => T, fix: (v: T) => T = (v) => v): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => fix(loadDraft<T>(key) ?? initial()));
  return [
    value,
    (v) => {
      setValue(v);
      saveDraft(key, v);
    },
  ];
}

/** Milisegundos que faltan para `deadline`, refrescados unas diez veces por segundo. */
export function useTimeLeft(deadline: number | null, onTick: (now: number) => void): number {
  const [now, setNow] = useState(gameNow);
  const tick = useRef(onTick);
  tick.current = onTick;
  useEffect(() => {
    if (deadline === null) return;
    const step = () => {
      const t = gameNow();
      setNow(t);
      tick.current(t);
    };
    step();
    const id = setInterval(step, 100);
    return () => clearInterval(id);
  }, [deadline]);
  return deadline === null ? 0 : Math.max(0, deadline - now);
}

/**
 * Tras cambiar de pantalla ignora los toques un instante: un doble toque no debe
 * pulsar el botón que acaba de aparecer bajo el dedo.
 */
export function useGhostTapGuard(screen: string, ms = 600): (e: MouseEvent) => void {
  const changedAt = useRef(0);
  useLayoutEffect(() => {
    changedAt.current = performance.now();
  }, [screen]);
  return (e) => {
    if (performance.now() - changedAt.current >= ms) return;
    e.preventDefault();
    e.stopPropagation();
  };
}

/** Ajusta el tamaño de letra para que la palabra llene la ficha sin partirse. */
export function useFitText(box: RefObject<HTMLElement | null>, text: RefObject<HTMLElement | null>, value: string): void {
  useLayoutEffect(() => {
    const b = box.current;
    const t = text.current;
    if (!b || !t) return;
    const fits = (px: number) => {
      t.style.fontSize = `${px}px`;
      return t.scrollWidth <= b.clientWidth && t.scrollHeight <= b.clientHeight;
    };
    const fit = () => {
      let lo = 16;
      let hi = 120;
      while (hi - lo > 1) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      t.style.fontSize = `${Math.floor(lo)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    document.fonts?.ready.then(fit).catch(() => {});
    return () => ro.disconnect();
  }, [box, text, value]);
}

/** Cuenta de 0 a `target` al aparecer; los cambios posteriores se ven al momento. */
export function useCountUp(target: number, ms = 900): number {
  const [progress, setProgress] = useState(() =>
    matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0,
  );
  useEffect(() => {
    const t0 = performance.now();
    let id = requestAnimationFrame(function step() {
      const p = Math.min(1, (performance.now() - t0) / ms);
      setProgress(1 - (1 - p) ** 2);
      if (p < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, [ms]);
  return Math.round(target * progress);
}

/**
 * Reduce la letra de un bloque lo justo para que quepa entero en su contenedor, sin deslizar.
 * Dentro, las medidas van en em para que todo encoja a la vez.
 */
export function useFitScreen(block: RefObject<HTMLElement | null>, max = 17, min = 11.5): void {
  useLayoutEffect(() => {
    const el = block.current;
    const view = el?.closest<HTMLElement>('.body');
    if (!el || !view) return;
    const fit = () => {
      for (let px = max; px >= min; px -= 0.25) {
        el.style.fontSize = `${px}px`;
        const title = el.querySelector('h1');
        const wide = title !== null && title.scrollWidth > title.clientWidth;
        if (!wide && view.scrollHeight <= view.clientHeight) break;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(view);
    document.fonts?.ready.then(fit).catch(() => {});
    return () => ro.disconnect();
  }, [block, max, min]);
}

/** Evita que la pantalla se apague mientras corre el cronómetro. */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    navigator.wakeLock
      ?.request('screen')
      .then((l) => {
        if (gone) void l.release();
        else lock = l;
      })
      .catch(() => {});
    return () => {
      gone = true;
      void lock?.release();
    };
  }, [active]);
}
