import { audioOut, isMuted, unlockAudio } from './audio';
import { readMp4 } from './mp4';

/**
 * Vídeo de Myrmidon Games al abrir el juego. Va dentro de la página, tal cual es el original
 * (sin recomprimir), así que sale igual en la web, en la APK y sin conexión.
 *
 * 1. Se intenta con la etiqueta <video>, con sonido y, si no dejan, en silencio.
 * 2. Con el ahorro de batería, el iPhone no deja arrancar ningún vídeo solo. Entonces se
 *    decodifican los mismos fotogramas y se pintan en un lienzo: se ve igual.
 * 3. Si el móvil tampoco puede con eso, queda el logo fijo.
 */
const START_LIMIT_MS = 1500;
const STILL_MS = 1500;
const FADE_MS = 400;

let cache: Uint8Array<ArrayBuffer> | null = null;
const videoBytes = (): Uint8Array<ArrayBuffer> =>
  (cache ??= Uint8Array.from(atob(document.getElementById('intro-video')!.textContent!.trim()), (c) => c.charCodeAt(0)));

/** Etiqueta <video>. Se resuelve al terminar y falla si no llega a arrancar. */
function withTag(box: HTMLElement): Promise<void> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(new Blob([videoBytes()], { type: 'video/mp4' }));
    let started = false;
    let over = false;
    const end = (ok: boolean) => {
      if (over) return;
      over = true;
      clearTimeout(limit);
      document.removeEventListener('visibilitychange', wake);
      if (!ok) {
        video.pause();
        video.remove();
      }
      // El fotograma final se queda en pantalla mientras se desvanece.
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      if (ok) resolve();
      else reject(new Error('el vídeo no arranca'));
    };
    const limit = setTimeout(() => !document.hidden && end(false), START_LIMIT_MS);
    // Si se sale de la app a mitad, al volver continúa.
    const wake = () => {
      if (!document.hidden && video.paused) video.play().catch(() => end(started));
    };
    document.addEventListener('visibilitychange', wake);
    video.playsInline = true;
    video.preload = 'auto';
    video.disablePictureInPicture = true;
    video.muted = isMuted();
    video.ontimeupdate = () => {
      // «playing» puede avisar sin que avance: solo cuenta si el tiempo corre.
      if (video.currentTime > 0) {
        started = true;
        clearTimeout(limit);
      }
    };
    video.onended = () => end(true);
    video.onerror = () => end(started);
    // Los navegadores no permiten sonido hasta que se toca la pantalla.
    box.onpointerup = () => {
      if (!isMuted()) video.muted = false;
    };
    video.src = url;
    box.append(video);
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => end(false));
    });
  });
}

/** Los mismos fotogramas, decodificados a mano y pintados en un lienzo. */
async function withCanvas(box: HTMLElement): Promise<void> {
  if (!('VideoDecoder' in window)) throw new Error('sin decodificador');
  const { samples, width, height, codec, description } = readMp4(videoBytes());
  const config = { codec, description, codedWidth: width, codedHeight: height };
  if (!(await VideoDecoder.isConfigSupported(config)).supported) throw new Error('vídeo no compatible');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d', { alpha: false })!;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, width, height);
  box.append(canvas);

  await new Promise<void>((resolve, reject) => {
    const ready: VideoFrame[] = [];
    const total = Math.max(...samples.map((s) => s.time + s.length)) / 1000;
    let fed = 0;
    let begin: number | null = null;
    let painted = performance.now();
    const fail = (e: unknown) => {
      cancelAnimationFrame(loop);
      ready.forEach((f) => f.close());
      canvas.remove();
      reject(e instanceof Error ? e : new Error(String(e)));
    };
    const decoder = new VideoDecoder({ output: (f) => ready.push(f), error: fail });
    decoder.configure(config);
    const feed = () => {
      // Unos pocos por delante: en crudo, cada fotograma ocupa 3 MB.
      while (fed < samples.length && decoder.decodeQueueSize + ready.length < 8) {
        const s = samples[fed++]!;
        decoder.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: s.time, duration: s.length, data: s.data }));
        if (fed === samples.length) decoder.flush().catch(() => {});
      }
    };
    const step = (now: number) => {
      if (decoder.state === 'closed') return;
      // Tras un parón (la app en segundo plano) sigue por donde iba, sin saltar.
      if (begin !== null && now - painted > 500) begin += now - painted;
      painted = now;
      feed();
      if (begin === null && ready.length > 0) {
        begin = now;
        box.onpointerup = () => void playSound(() => (performance.now() - begin!) / 1000);
      }
      const at = begin === null ? 0 : now - begin;
      let frame: VideoFrame | undefined;
      while (ready[0] && ready[0].timestamp / 1000 <= at) {
        frame?.close();
        frame = ready.shift();
      }
      if (frame) {
        pen.drawImage(frame, 0, 0, width, height);
        frame.close();
      }
      if (begin !== null && at >= total) {
        ready.forEach((f) => f.close());
        decoder.close();
        resolve();
      } else loop = requestAnimationFrame(step);
    };
    let loop = requestAnimationFrame(step);
    setTimeout(() => begin === null && fail('el decodificador no responde'), 3000);
  });
}

/** En el lienzo, el sonido entra al tocar la pantalla, por el punto en el que va la imagen. */
async function playSound(position: () => number): Promise<void> {
  if (isMuted()) return;
  unlockAudio();
  const audio = audioOut();
  if (!audio) return;
  try {
    const sound = await audio.ctx.decodeAudioData(videoBytes().slice().buffer);
    if (position() >= sound.duration) return;
    const source = audio.ctx.createBufferSource();
    source.buffer = sound;
    source.connect(audio.ctx.destination);
    source.start(0, position());
  } catch {
    /* se queda en silencio */
  }
}

async function withStill(box: HTMLElement): Promise<void> {
  const img = new Image();
  img.src = document.getElementById('intro-still')!.textContent!.trim();
  box.append(img);
  await new Promise((r) => setTimeout(r, STILL_MS));
}

/** Enseña el vídeo a pantalla completa. Se resuelve cuando ha terminado. */
export async function playIntro(): Promise<void> {
  const box = document.createElement('div');
  box.className = 'intro';
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', 'Myrmidon Games');
  const app = document.getElementById('root')!;
  app.inert = true;
  document.body.append(box);
  // El fondo blanco que trae la página ya no hace falta: lo pone esta capa.
  document.documentElement.classList.remove('opening');
  try {
    await withTag(box)
      .catch(() => withCanvas(box))
      .catch(() => withStill(box));
  } finally {
    app.inert = false;
    box.classList.add('out');
    setTimeout(() => box.remove(), FADE_MS);
  }
}
