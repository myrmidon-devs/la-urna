import { codeIndex, type Open } from './transport';

/**
 * Servidores MQTT públicos y gratuitos: solo reparten mensajes, no guardan nada.
 * La primera letra del código dice cuál toca, así todos van al mismo sin configurar nada.
 * Para no depender de terceros, cambia esta lista por un servidor propio.
 */
const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];

const KEEP_ALIVE_S = 30;
const utf8 = new TextEncoder();

/** Paquete MQTT 3.1.1: tipo, longitud variable y contenido. */
function packet(type: number, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const size = parts.reduce((n, p) => n + p.length, 0);
  const head = [type];
  let n = size;
  do {
    head.push((n % 128) | (n >= 128 ? 128 : 0));
    n = Math.floor(n / 128);
  } while (n > 0);
  const out = new Uint8Array(head.length + size);
  out.set(head);
  let at = head.length;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

const text = (s: string): Uint8Array => {
  const b = utf8.encode(s);
  return Uint8Array.of(b.length >> 8, b.length & 255, ...b);
};

export const openMqtt: Open = async (room, role, onMessage, onStatus) => {
  // `room` llega como «<código>:<sala>»: el código elige servidor y la sala, el tema.
  const [code = '', topic = ''] = room.split(':');
  const url = BROKERS[codeIndex(code) % BROKERS.length]!;
  const inbox = `laurna/1/${topic}/${role === 'host' ? 'c' : 'h'}`;
  const outbox = `laurna/1/${topic}/${role === 'host' ? 'h' : 'c'}`;
  let ws: WebSocket | null = null;
  let ready = false;
  let closed = false;
  let tries = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let heard = 0;

  function connect(): void {
    if (closed) return;
    clearTimeout(retry);
    const sock = new WebSocket(url, 'mqtt');
    ws = sock;
    heard = Date.now();
    sock.binaryType = 'arraybuffer';
    let buffer = new Uint8Array(0);
    sock.onopen = () => {
      const id = `laurna-${Math.random().toString(36).slice(2, 14)}`;
      sock.send(packet(0x10, text('MQTT'), Uint8Array.of(4, 2, 0, KEEP_ALIVE_S), text(id)));
    };
    sock.onmessage = (e) => {
      heard = Date.now();
      const add = new Uint8Array(e.data as ArrayBuffer);
      const all = new Uint8Array(buffer.length + add.length);
      all.set(buffer);
      all.set(add, buffer.length);
      buffer = all;
      for (;;) {
        // Un mensaje de red puede traer varios paquetes, o medio.
        let size = 0;
        let at = 1;
        let shift = 0;
        let byte = 128;
        while (byte & 128) {
          if (at >= buffer.length || at > 4) return;
          byte = buffer[at++]!;
          size += (byte & 127) << shift;
          shift += 7;
        }
        if (buffer.length < at + size) return;
        const type = buffer[0]! >> 4;
        const qos = (buffer[0]! >> 1) & 3;
        const body = buffer.slice(at, at + size);
        buffer = buffer.slice(at + size);
        if (type === 2 && body[1] === 0) sock.send(packet(0x82, Uint8Array.of(0, 1), text(inbox), Uint8Array.of(0)));
        else if (type === 2) sock.close();
        else if (type === 9) {
          ready = true;
          tries = 0;
          onStatus('on');
        } else if (type === 3) {
          const skip = 2 + ((body[0]! << 8) | body[1]!) + (qos ? 2 : 0);
          onMessage(new TextDecoder().decode(body.subarray(skip)));
        }
      }
    };
    sock.onclose = () => {
      if (ws !== sock) return;
      ready = false;
      if (closed) return;
      onStatus(++tries > 3 ? 'failed' : 'off');
      retry = setTimeout(connect, Math.min(8000, 500 * 2 ** tries));
    };
    sock.onerror = () => sock.close();
  }

  const ping = setInterval(() => {
    if (ready) ws?.send(packet(0xc0));
    // Conexión muerta sin aviso (cambio de wifi a datos): se abre otra.
    if (ws && Date.now() - heard > 25_000) reopen();
  }, 10_000);
  function reopen(): void {
    const old = ws;
    ws = null;
    ready = false;
    old?.close();
    connect();
  }
  const wake = () => {
    if (!document.hidden && (!ws || ws.readyState > 1 || Date.now() - heard > 12_000)) reopen();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  connect();

  return {
    send: (msg) => {
      if (ready && ws?.readyState === 1) ws.send(packet(0x30, text(outbox), utf8.encode(msg)));
    },
    close: () => {
      closed = true;
      clearInterval(ping);
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      ws?.close();
    },
  };
};
