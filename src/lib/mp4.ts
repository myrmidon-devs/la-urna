/**
 * Lector mínimo de MP4: saca los fotogramas comprimidos de la pista de vídeo para
 * decodificarlos con WebCodecs, sin pasar por la etiqueta <video>.
 */
export interface Mp4Video {
  codec: string;
  description: Uint8Array;
  width: number;
  height: number;
  /** En orden de decodificación; `time` y `length`, en microsegundos. */
  samples: { data: Uint8Array; key: boolean; time: number; length: number }[];
}

interface Box {
  type: string;
  start: number; // del contenido, sin la cabecera
  end: number;
}

export function readMp4(bytes: Uint8Array): Mp4Video {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at: number) => view.getUint32(at);
  const name = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

  function boxes(start: number, end: number): Box[] {
    const out: Box[] = [];
    for (let at = start; at + 8 <= end; ) {
      let size = u32(at);
      let head = 8;
      if (size === 1) {
        size = Number(view.getBigUint64(at + 8));
        head = 16;
      } else if (size === 0) size = end - at;
      if (size < head) break;
      out.push({ type: name(at + 4), start: at + head, end: at + size });
      at += size;
    }
    return out;
  }
  const inside = (b: Box, ...path: string[]): Box => {
    let box = b;
    for (const type of path) {
      const next = boxes(box.start, box.end).find((x) => x.type === type);
      if (!next) throw new Error(`MP4 sin ${type}`);
      box = next;
    }
    return box;
  };
  const maybe = (b: Box, type: string) => boxes(b.start, b.end).find((x) => x.type === type);

  const moov = inside({ type: '', start: 0, end: bytes.length }, 'moov');
  const track = boxes(moov.start, moov.end)
    .filter((b) => b.type === 'trak')
    .find((t) => name(inside(t, 'mdia', 'hdlr').start + 8) === 'vide');
  if (!track) throw new Error('MP4 sin vídeo');

  const mdhd = inside(track, 'mdia', 'mdhd');
  const scale = u32(mdhd.start + (bytes[mdhd.start] === 1 ? 20 : 12));
  const stbl = inside(track, 'mdia', 'minf', 'stbl');
  const entry = boxes(inside(stbl, 'stsd').start + 8, inside(stbl, 'stsd').end)[0]!;
  const avcC = boxes(entry.start + 78, entry.end).find((b) => b.type === 'avcC')!;
  const description = bytes.slice(avcC.start, avcC.end);
  const hex = (n: number) => n.toString(16).padStart(2, '0');

  /** Tablas «cuántos seguidos, qué valor» desplegadas a un valor por fotograma. */
  const runs = (b: Box | undefined, read: (at: number) => number): number[] => {
    const out: number[] = [];
    if (b) for (let i = 0; i < u32(b.start + 4); i++) out.push(...Array<number>(u32(b.start + 8 + i * 8)).fill(read(b.start + 12 + i * 8)));
    return out;
  };
  const lengths = runs(inside(stbl, 'stts'), u32);
  const shifts = runs(maybe(stbl, 'ctts'), (at) => view.getInt32(at));

  const stsz = inside(stbl, 'stsz');
  const fixed = u32(stsz.start + 4);
  const count = u32(stsz.start + 8);
  const stss = maybe(stbl, 'stss');
  const keys = stss && new Set(Array.from({ length: u32(stss.start + 4) }, (_, i) => u32(stss.start + 8 + i * 4) - 1));
  const co64 = maybe(stbl, 'co64');
  const chunks = co64 ?? inside(stbl, 'stco');
  const offset = (i: number) => (co64 ? Number(view.getBigUint64(chunks.start + 8 + i * 8)) : u32(chunks.start + 8 + i * 4));
  const stsc = inside(stbl, 'stsc');
  const groups = Array.from({ length: u32(stsc.start + 4) }, (_, i) => ({
    first: u32(stsc.start + 8 + i * 12) - 1,
    per: u32(stsc.start + 12 + i * 12),
  }));

  const samples: Mp4Video['samples'] = [];
  let decodeAt = 0;
  for (let c = 0; c < u32(chunks.start + 4); c++) {
    let at = offset(c);
    const per = groups.filter((g) => g.first <= c).pop()!.per;
    for (let k = 0; k < per && samples.length < count; k++) {
      const i = samples.length;
      const size = fixed || u32(stsz.start + 12 + i * 4);
      samples.push({
        data: bytes.subarray(at, at + size),
        key: !keys || keys.has(i),
        time: ((decodeAt + (shifts[i] ?? 0)) / scale) * 1e6,
        length: (lengths[i]! / scale) * 1e6,
      });
      decodeAt += lengths[i]!;
      at += size;
    }
  }
  const first = Math.min(...samples.map((s) => s.time));
  samples.forEach((s) => (s.time = Math.round(s.time - first)));
  return {
    codec: `avc1.${hex(description[1]!)}${hex(description[2]!)}${hex(description[3]!)}`,
    description,
    width: view.getUint16(entry.start + 24),
    height: view.getUint16(entry.start + 26),
    samples,
  };
}
