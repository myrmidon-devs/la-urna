# La Urna

Juego de fiesta de dos a cuatro equipos: cada jugador mete de una a cinco palabras en la urna y se adivinan en cuatro rondas (descripción, una sola palabra, mímica y sonidos). React + TypeScript, sin backend ni cuentas.

## Ponerlo en marcha

Hace falta Node 20 o superior.

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # genera dist/index.html
npm test           # pruebas del motor
npm run typecheck
```

Para probarlo en el móvil con `npm run dev`, abre `http://IP-DE-TU-ORDENADOR:5173` en la misma wifi.

`dist/index.html` es un único archivo con todo dentro: se puede subir tal cual a cualquier alojamiento estático. Las tipografías se cargan de Google Fonts; sin conexión se usan las del sistema.

## App de Android

```bash
npm run build
pip install cryptography
python3 android/build_apk.py clave.pem   # genera dist/LaUrna.apk
```

El script empaqueta `dist/index.html` en una APK sin necesitar el SDK de Android. La primera vez crea `clave.pem`: guárdala y no la subas al repositorio, porque las actualizaciones tienen que firmarse con la misma. Para publicar una versión nueva, sube `VERSION_CODE` en el script.

## Cada uno con su móvil

Uno crea la partida y los demás entran con un código de 5 caracteres, como en Kahoot. El móvil que la crea lleva el estado y ejecuta el motor; los demás le envían acciones numeradas que se repiten hasta que las confirma, así que un corte de red no pierde aciertos.

- Se entra desde la APK (Android) o desde la web (cualquier móvil), y se pueden mezclar en la misma partida.
- Los mensajes pasan por un servidor MQTT público y gratuito (`src/net/mqtt.ts`), cifrados con una clave que sale del código. No necesita cuentas ni servidor propio, pero tampoco hay garantía de servicio: para un uso serio, pon ahí la dirección de uno vuestro.
- El código sirve también como enlace: `https://vuestra-web/#CODIGO`.

## Vídeo de apertura y modo desarrollador

`assets/intro.mp4` sale cada vez que se abre el juego. Se incrusta sin recomprimir; para cambiarlo, sustituye ese archivo y `assets/intro-final.png` (el último fotograma, por si un móvil no puede reproducirlo). Con el ahorro de batería el iPhone bloquea los vídeos automáticos; entonces se pintan los mismos fotogramas en un lienzo.

En **Ajustes**, tocando cinco veces la versión, aparece el modo desarrollador. «Iniciar como nuevo» borra lo guardado en ese móvil y repite la apertura completa. «Partida de prueba» crea una con jugadores y palabras de ejemplo.

## Organización

| Carpeta | Contenido |
| --- | --- |
| `src/engine` | Reglas del juego. Funciones puras, sin React ni navegador |
| `src/net` | Partida en línea: sesión, cifrado y conexiones |
| `src/lib` | Estado, guardado, sonido y hooks |
| `src/components` | Piezas reutilizables |
| `src/screens` | Pantallas |
| `android` | Generador de la APK, icono y tipografía de títulos (licencia OFL) |
| `tests` | Pruebas del motor, con 500 partidas simuladas |

## Reglas que fija el motor

- **Puntos:** no se guardan aparte, se calculan a partir de los turnos jugados.
- **Tiempo:** se compara con la hora de fin del turno. Un turno dura 30 segundos (20 en la ronda de sonidos) y un toque a partir del cero no puntúa.
- **Pasar:** dos veces por turno como máximo. La palabra se aparta. Si la urna se agota, las pasadas vuelven a salir en el mismo turno; si no, vuelven al acabar. La última palabra no se puede pasar.
- **Rondas:** acaban al acertar todas las palabras, aunque sobre tiempo. El orden de los equipos sigue alternándose de una ronda a otra, salvo en el caso siguiente.
- **Último turno corto:** si quien vacía la urna acierta 3 palabras o menos, o gasta un tercio del turno o menos, empieza también la ronda siguiente con su turno completo. No se aplica al primer turno de la ronda, que tuvo la urna entera.
- **Sin trampas:** las palabras metidas en la urna no se pueden ver ni cambiar, y lo que se está escribiendo no se guarda hasta pulsar A LA URNA.
- **Música:** se genera en `src/lib/music.ts`, sin archivos de audio. Se calla en la ronda de sonidos y, en línea, solo suena en el móvil que crea la partida.
- **Recarga:** el turno en marcha vuelve en pausa, con el tiempo que quedaba y la palabra tapada.

## Cambios habituales

- Duración del turno en cada ronda: `seconds`, en `src/engine/rounds.ts`.
- Pases por turno, límites del último turno corto, palabras recomendadas y número de equipos y jugadores: constantes al principio de `src/engine/engine.ts`.
- Palabras de ejemplo: `src/engine/samples.ts`.
- Textos de las rondas: `src/engine/rounds.ts`.
- Colores: variables al principio de `src/styles.css`.
