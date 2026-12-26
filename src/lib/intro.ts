import { isMuted } from './audio';

/**
 * Vídeo de Myrmidon Games al abrir el juego. Va dentro de la página, tal cual es el original
 * (sin recomprimir), así que sale igual en la web, en la APK y sin conexión.
 */
const START_LIMIT_MS = 3000; // si no arranca en este tiempo, no se deja a nadie esperando
const STILL_MS = 1500;
const FADE_MS = 400;

let url: string | null = null;

function videoUrl(): string {
  if (!url) {
    const raw = atob(document.getElementById('intro-video')!.textContent!.trim());
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    // Un Blob, y no una dirección data:, porque en iPhone los vídeos data: fallan.
    url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
  }
  return url;
}

/** Enseña el vídeo a pantalla completa. Se resuelve cuando ha terminado. */
export function playIntro(): Promise<void> {
  const box = document.createElement('div');
  box.className = 'intro';
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'Myrmidon Games');
  const app = document.getElementById('root')!;
  app.inert = true;
  document.body.append(box);
  // El fondo blanco que trae la página ya no hace falta: lo pone esta capa.
  document.documentElement.classList.remove('opening');

  return new Promise((resolve) => {
    let over = false;
    const finish = () => {
      if (over) return;
      over = true;
      app.inert = false;
      box.classList.add('out');
      setTimeout(() => box.remove(), FADE_MS);
      resolve();
    };
    /** Con el ahorro de batería, el iPhone no deja reproducir nada solo: se enseña el logo fijo. */
    const still = () => {
      if (over) return;
      const img = new Image();
      img.src = document.getElementById('intro-still')!.textContent!.trim();
      box.replaceChildren(img);
      setTimeout(finish, STILL_MS);
    };

    try {
      const video = document.createElement('video');
      video.playsInline = true;
      video.preload = 'auto';
      video.disablePictureInPicture = true;
      video.muted = isMuted();
      video.src = videoUrl();
      box.append(video);

      const limit = setTimeout(still, START_LIMIT_MS);
      video.onplaying = () => clearTimeout(limit);
      video.onended = finish;
      video.onerror = () => {
        clearTimeout(limit);
        still();
      };
      // Si se sale de la app a mitad, al volver continúa.
      const wake = () => {
        if (over) document.removeEventListener('visibilitychange', wake);
        else if (!document.hidden && video.paused) video.play().catch(finish);
      };
      document.addEventListener('visibilitychange', wake);
      // Los navegadores no permiten sonido hasta que se toca la pantalla.
      box.onpointerup = () => {
        if (!isMuted()) video.muted = false;
      };
      video.play().catch(() => {
        video.muted = true;
        video.play().catch(() => {
          clearTimeout(limit);
          still();
        });
      });
    } catch {
      still();
    }
  });
}
