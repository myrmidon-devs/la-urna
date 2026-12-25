import type { Open } from './transport';

/**
 * Dentro de Claude no se puede abrir conexiones propias, pero hay salas entre quienes tienen
 * la página abierta. Los invitados solo pueden publicar su «presencia»; quien crea, emite.
 */
interface Peer {
  peer: string;
  presence: Record<string, unknown>;
}
interface NamedRoom {
  emit(topic: string, data: unknown): Promise<void>;
  on(topic: string, fn: (m: { peer: string; data?: unknown }) => void, onError?: () => void): () => void;
  presence(patch: Record<string, unknown>): Promise<void>;
  onPeers(fn: (c: { peers: readonly Peer[] }) => void, onError?: () => void): () => void;
  onConnection(fn: (on: boolean) => void, onError?: () => void): () => void;
  leave(): Promise<void>;
}
interface ClaudePage {
  use?: (name: string) => Promise<{ join(name: string): Promise<NamedRoom> } | null>;
}

export const claudePage = (): ClaudePage | undefined => (window as unknown as { claude?: ClaudePage }).claude;

const TOPIC = 'urna';
const CHUNK = 3000; // cada mensaje admite 4 KB

export const openClaudeRoom: Open = async (room, role, onMessage, onStatus) => {
  const api = await claudePage()?.use?.('room');
  if (!api) throw new Error('sala no disponible');
  const r = await api.join(`urna-${room.split(':')[1]}`);
  const failed = () => onStatus('failed');
  const latest = new Map<string, unknown>();
  const parts = new Map<string, { id: number; got: string[] }>();

  if (role === 'host')
    r.onPeers(({ peers }) => {
      for (const p of peers) {
        const m = p.presence.m;
        if (typeof m !== 'string' || latest.get(p.peer) === m) continue;
        latest.set(p.peer, m);
        onMessage(m);
      }
    }, failed);
  else
    r.on(TOPIC, ({ peer, data }) => {
      const d = data as { id: number; i: number; n: number; t: string };
      if (typeof d?.t !== 'string') return;
      let p = parts.get(peer);
      if (!p || p.id !== d.id) parts.set(peer, (p = { id: d.id, got: [] }));
      p.got[d.i] = d.t;
      if (p.got.filter(Boolean).length === d.n) onMessage(p.got.join(''));
    }, failed);
  r.onConnection((on) => onStatus(on ? 'on' : 'off'), failed);

  let id = 0;
  return {
    send: (msg) => {
      if (role === 'client') {
        r.presence({ m: msg }).catch(() => {});
        return;
      }
      id++;
      const n = Math.ceil(msg.length / CHUNK);
      for (let i = 0; i < n; i++)
        r.emit(TOPIC, { id, i, n, t: msg.slice(i * CHUNK, (i + 1) * CHUNK) }).catch((e: { code?: string }) => {
          if (e?.code === 'not_permitted') failed();
        });
    },
    close: () => void r.leave().catch(() => {}),
  };
};
