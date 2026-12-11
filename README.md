# Dartónico

App web instalable (PWA) para entrenar dardos, guardar estadísticas y hacer de marcador X01 en partidas locales.
Sin dependencias ni build: HTML + CSS + JS. Los datos viven en el `localStorage` del móvil (exportables a JSON desde Ajustes).

## Probar en local

```bash
python3 -m http.server 8765
```

Abrir http://localhost:8765

## Instalar en el móvil

Para instalarla el móvil necesita abrirla por **HTTPS**. Lo más sencillo y gratis es GitHub Pages:

1. Crear un repositorio en GitHub y subir esta carpeta.
2. Settings → Pages → Deploy from branch → `main` / root.
3. Abrir la URL `https://<usuario>.github.io/<repo>/` en el móvil:
   - Android (Chrome): menú ⋮ → «Instalar aplicación».
   - iPhone (Safari): Compartir → «Añadir a pantalla de inicio».

Funciona sin conexión una vez instalada. Al cambiar archivos, sube la versión de `CACHE` en `sw.js`.

## Estructura

- `app.js` — estado, ejercicios, marcador X01, estadísticas y vistas.
- `checkout.js` — calculadora de cierres (double out).
- `board.js` — diana táctil: geometría real (mm) y dibujo SVG.
- `training.js` — Puntos al 19, Primeros 9, Catch 40 y JDC Challenge.
- `games.js` — Cricket, Shanghái, Burma Road y Killer (solo o con amigos).
- `cpu.js` — rival CPU para X01: simula cada dardo sobre la diana.
- `sw.js` — service worker (offline).
- `manifest.webmanifest`, `icons/` — instalación como app.

## Ejercicios

| Ejercicio | Trabaja | Objetivo (paso de media ~38 a ~45) |
|---|---|---|
| Alrededor del reloj | Precisión / calentamiento | ≤ 50 dardos |
| Reloj con premio (D salta 1, T salta 2) | Precisión / triples | ≤ 40 dardos |
| Puntos al 20 (30 dardos) | Scoring / agrupación | ≥ 450 pts |
| Bob's 27 | Dobles | ≥ 100 pts (si te eliminan cuenta el doble alcanzado, p. ej. «✗ D7», y vale 0 para la media) |
| Escalera de cierres | Cierres | llegar a 55 |
| Reloj de dobles | Dobles | ≤ 130 dardos |
| Reloj de triples | Precisión | ≤ 150 dardos |
| Quiz de cierres (sin diana) | Rutas de cierre | ≥ 18/20 aciertos |
| Puntos al 19 (30 dardos) | Scoring / plan B | ≥ 430 pts |
| Primeros 9 (5 series) | Scoring de arranque | ≥ 40 de media |
| Catch 40 (61→100, 6 dardos) | Cierres de 61 a 100 | ≥ 25 pts |
| JDC Challenge | Puntuación y dobles | ≥ 330 pts |
| Cricket en solitario | Triples 15–20 y Bull | ≤ 80 dardos para cerrarlo todo |
| Shanghái 1→20 | Precisión / triples | ≥ 170 pts |
| Burma Road | Constancia (fallar te deja en la mitad) | ≥ 90 pts |

Los objetivos de la tabla son el **nivel 1**. Suben solos: cuando la media de 5 sesiones jugadas en un nivel alcanza su objetivo, se pasa al siguiente (los niveles están en `levels` de cada ejercicio en `DRILLS`, `app.js`). La media en partidas X01 tiene sus propios niveles: 45 → 50 → 55 → 60 → 70.
El nivel se calcula siempre a partir del historial guardado, así que se conserva al exportar e importar datos.

## Tiempo de respuesta en el quiz

El quiz de cierres mide cuánto tardas en cada pregunta, desde que aparece hasta que tocas una opción (más de 60 s cuenta como pausa y no entra en la media). Se ve tras cada respuesta, en el resultado y en Stats, con una gráfica de la media por sesión.

## Sesión guiada

En Entrenar, «Sesión guiada» encadena los ejercicios del día: reloj para calentar, el foco (lo más flojo respecto a su objetivo), Puntos al 20, Bob's 27 y escalera (o Catch 40 cuando la escalera pasa de 60). Si no has hecho Primeros 9 ni JDC en la última semana, añade Primeros 9. Al guardar cada uno arranca el siguiente; la sesión se guarda y se puede seguir si se cierra la app (dura hasta el final del día).

## Juegos con amigos

En la pestaña Partida se elige el juego: X01, Cricket (normal o cut-throat), Shanghái (1→7, 1→10 o 1→20), Burma Road o Killer (2 jugadores o más). Se marca dardo a dardo, tocando la diana o con botones, y la voz canta las jugadas y de quién es el turno. Cricket, Shanghái y Burma Road con un solo jugador cuentan como ejercicio, con sus niveles; con varios se guardan en «Últimos juegos». La lógica está en `games.js`: cada dardo se guarda como `número × 10 + multiplicador` y el estado se recalcula desde la lista de dardos, así que deshacer es quitar el último.

## Tus dobles

En X01 con double out, cuando te quedan 50 o menos y marcas tocando la diana, la partida pasa a marcarse dardo a dardo: la diana se acerca a la ruta sugerida y cada dardo tirado con un resto que se cierra de un dardo (≤40 par o 50) cuenta como intento a ese doble. Con el teclado se puede seguir marcando la tirada entera, pero entonces no se miden los dobles. Bob's 27 y el reloj de dobles también guardan los dardos y aciertos de cada doble (desde esta versión).

En Stats, «Tus dobles» muestra el porcentaje por doble en partida y en entreno, y cuáles son tus mejores y peores. Cuando un doble lleva 12 dardos o más, `Checkout.personal()` ajusta su coste: las rutas de cierre que sugiere la app prefieren los dobles que de verdad metes.

## Rival CPU

En la pestaña Partida, con X01, se puede jugar «Contra la CPU». El nivel es la media por tirada del bot (de 30 a 90); la app te sugiere el más cercano a tu media de las 5 últimas partidas y enseña tu balance (ganadas-perdidas) contra cada nivel. Cuando le ganas 3 de las 5 últimas a un nivel, te propone subir.

La CPU no inventa puntuaciones: apunta como una persona (T20 para puntuar, la ruta de cierre de `checkout.js` al final, prepara con sencillos cuando no hay cierre) y cada dardo cae con un error gaussiano sobre la geometría real de la diana, así que falla al 1 y al 5, se sale del doble o hace bust. El error de cada nivel (`SIGMA` en `cpu.js`) está calibrado simulando miles de legs de 501 con double out. Sus dardos se ven uno a uno sobre la diana; deshacer quita también su tirada y te devuelve el turno.

## Juegos de dardos

En Ajustes se añaden los juegos de dardos de cada jugador. El juego activo (selector en Entrenar y en la configuración de la partida) queda apuntado en cada ejercicio y partida. En Stats, «Comparativa de dardos» enseña la media con cada juego y, con al menos 5 sesiones con cada uno, dice si la diferencia es real (prueba t de Welch, |t| ≥ 2) o puede ser casualidad.

## Diana táctil y dónde caen tus dardos

En Puntos al 20 y en los relojes se marca cada dardo tocando la diana, que funciona como una botonera: basta con tocar el número, el triple o el doble donde cayó. El modo con botones sigue disponible («⌨ Botones»). En Stats, «Dónde caen tus dardos» reparte los dardos de Puntos al 20 y al 19 por segmento (triple, el número, el vecino de la derecha y el de la izquierda, otros) y dice si tienes un sesgo lateral; también por juego de dardos. No se usa la posición exacta del toque: al marcar deprisa no es fiable, así que no hay mapa de calor ni dispersión en mm.

## Voz

La app canta los puntos con la síntesis de voz del propio móvil (`speechSynthesis`, sin conexión): la puntuación de cada tirada en X01 y lo que le queda al siguiente cuando está en zona de cierre, y cada dardo o el siguiente objetivo en los ejercicios. Se activa, se elige voz y velocidad en Ajustes, y se silencia con 🔊/🔇 en la propia pantalla de juego.
Con «Énfasis y efectos» activado, cada frase lleva su tono y velocidad según lo buena que sea la tirada (`scoreCall` en `app.js`) y suenan efectos sintetizados con Web Audio (fanfarria en el 180 y al ganar, «bust» grave), sin archivos de audio.
