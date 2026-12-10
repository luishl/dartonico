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
- `sw.js` — service worker (offline).
- `manifest.webmanifest`, `icons/` — instalación como app.

## Ejercicios

| Ejercicio | Trabaja | Objetivo (paso de media ~38 a ~45) |
|---|---|---|
| Alrededor del reloj | Precisión / calentamiento | ≤ 50 dardos |
| Reloj con premio (D salta 1, T salta 2) | Precisión / triples | ≤ 40 dardos |
| Puntos al 20 (30 dardos) | Scoring / agrupación | ≥ 450 pts |
| Bob's 27 | Dobles | ≥ 100 pts |
| Escalera de cierres | Cierres | llegar a 55 |
| Reloj de dobles | Dobles | ≤ 130 dardos |
| Reloj de triples | Precisión | ≤ 150 dardos |
| Quiz de cierres (sin diana) | Rutas de cierre | ≥ 18/20 aciertos |

Los objetivos están en `DRILLS` dentro de `app.js`; súbelos a medida que mejores.
