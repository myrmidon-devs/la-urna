/** El servidor intermedio es público: todo viaja cifrado con una clave que sale del código. */
export interface Cipher {
  room: string;
  seal(text: string): Promise<string>;
  open(text: string): Promise<string>;
}

const utf8 = new TextEncoder();
const toText = (b: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};
const toBytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function cipherFor(code: string): Promise<Cipher> {
  const base = await crypto.subtle.importKey('raw', utf8.encode(code), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
  const params = (salt: string) => ({ name: 'PBKDF2', hash: 'SHA-256', iterations: 150_000, salt: utf8.encode(salt) });
  const key = await crypto.subtle.deriveKey(params('la-urna/clave'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const id = new Uint8Array(await crypto.subtle.deriveBits(params('la-urna/sala'), base, 80));
  return {
    room: Array.from(id, (b) => b.toString(16).padStart(2, '0')).join(''),
    async seal(text) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8.encode(text)));
      const out = new Uint8Array(12 + data.length);
      out.set(iv);
      out.set(data, 12);
      return toText(out);
    },
    async open(text) {
      const b = toBytes(text);
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, key, b.subarray(12));
      return new TextDecoder().decode(plain);
    },
  };
}
