/**
 * La vista previa dentro de Claude no deja abrir conexiones: ahí solo se ofrece jugar con
 * un móvil. La partida con código funciona en la web y en la APK.
 */
export const canPlayOnline = (): boolean => !(window as unknown as { claude?: { use?: unknown } }).claude?.use;

/** Canal por el que se hablan los móviles. */
export type Role = 'host' | 'client';
export type LinkStatus = 'on' | 'off' | 'failed';

export interface Link {
  /** `host` llega a todos los invitados; `client`, solo a quien creó la partida. */
  send(text: string): void;
  close(): void;
}

export type Open = (
  code: string,
  role: Role,
  onMessage: (text: string) => void,
  onStatus: (s: LinkStatus) => void,
) => Promise<Link>;

// Sin letras ni números que se confundan al dictarlos (O/0, I/1/L, S/5).
const ALPHABET = 'ABCDEFGHJKMNPQRTUVWXYZ2346789';
export const CODE_LENGTH = 5;

export function newCode(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(CODE_LENGTH)), (n) => ALPHABET[n % ALPHABET.length]).join('');
}

export const cleanCode = (s: string): string =>
  [...s.toUpperCase()].filter((c) => ALPHABET.includes(c)).join('').slice(0, CODE_LENGTH);

export const codeIndex = (code: string): number => ALPHABET.indexOf(code[0] ?? 'A');
