## Why

El profe pidió (2026-12-09) «separar en dos carpetas todo lo que es de juegos y lo que es de clases (Inglés y
Secundaria)». Hoy el servidor tiene 184 archivos sueltos en `server/`, las clases de Secundaria viven dentro de `ingles/`
y las pruebas E2E están mezcladas en una sola carpeta. Cuesta encontrar qué toca a cada área y qué se comparte.

## What Changes

- Frontend: `ingles/` pasa a `clases/ingles/` y los `secundaria*` pasan a `clases/secundaria/`. `juegos/` no se mueve.
  `ingles.html`, `secundaria.html`, `juegos.html` e `index.html` se quedan en la raíz: **las ligas no cambian**.
- Servidor: `server/juegos/` (salas, partidas, karts, brigada, futbolito…) y `server/clases/` (actividades, alumnos,
  grupos, misiones, revisión, Secundaria…), cada uno con sus pruebas. En `server/` queda lo compartido (`main.ts`, sesión,
  almacén, caché, interruptores, salud, motor de fechas).
- Pruebas E2E: `tests/e2e/clases/`, `tests/e2e/juegos/` y `tests/e2e/plataforma/` (portal y login); `correr.sh` las
  encuentra por nombre, como antes.
- Herramientas: `herramientas/clases/` (material de Inglés, migración) y `herramientas/juegos/` (generar fútbol).
- Solo cambia una liga pública: la guía en PDF del «📚 Material de estudio» (`ingles/material/…` →
  `clases/ingles/material/…`). La plataforma ya muestra la nueva desde `indice.json`.

## Capabilities

### Modified Capabilities
- `plataforma`: organización del repositorio por área.

## Impact

- Sin cambios de comportamiento: el contrato HTTP, la matriz de acceso y los datos no cambian. Deno Deploy sigue con
  `server/main.ts` y la CI con `deno test -A server/`.
- Referencias: imports, docs, specs vivas, cambios abiertos y skills (`ai-specs` + espejos) apuntan a las rutas nuevas.
  Los cambios archivados se dejan como historia.
- Acciones externas: ninguna (GitHub Pages publica las rutas nuevas con el merge).
