export type RoundIcon = 'talk' | 'one' | 'mime' | 'sound';

export interface RoundInfo {
  name: string;
  icon: RoundIcon;
  goal: string;
  yes: string[];
  no: string[];
  example: { word: string; good: string; bad?: string };
}

export const ROUNDS: readonly RoundInfo[] = [
  {
    name: 'Descripción',
    icon: 'talk',
    goal: 'Describe la palabra hasta que tu equipo la adivine.',
    yes: [
      'Hablar libremente, con todas las palabras que quieras',
      'Explicar su significado, utilidad, características o contexto',
    ],
    no: ['Decir la palabra ni partes evidentes de ella', 'Deletrear'],
    example: { word: 'Elefante', good: '«Es un animal enorme, tiene trompa y grandes orejas»' },
  },
  {
    name: 'Una sola palabra',
    icon: 'one',
    goal: 'Una única palabra como pista. Elígela bien.',
    yes: ['Decir una sola palabra'],
    no: ['Frases', 'Gestos', 'Palabras derivadas o de la misma familia léxica'],
    example: { word: 'Café', good: '«Desayuno»', bad: '«Cafetería»' },
  },
  {
    name: 'Mímica',
    icon: 'mime',
    goal: 'Represéntala con gestos y movimientos, en silencio.',
    yes: ['Usar el cuerpo y los gestos'],
    no: ['Hablar', 'Emitir sonidos', 'Escribir o dibujar'],
    example: { word: 'Guitarra', good: 'Rasguear una guitarra invisible' },
  },
  {
    name: 'Sonidos',
    icon: 'sound',
    goal: 'Solo sonidos. Cuanto más ridículo, mejor.',
    yes: ['Imitar animales, objetos, situaciones o lo que evoque la palabra'],
    no: ['Decir palabras o frases', 'Gestos que revelen la respuesta'],
    example: { word: 'Tren', good: '«Chucu-chucu… ¡piiiii!»' },
  },
];
