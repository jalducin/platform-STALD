# Reporte Step 3 — Pruebas y verificación de estado

- Fecha: 2026-12-09
- Cambio: separar-juegos-y-clases
- Agente: Claude Code (Opus 5.5)

## Comandos ejecutados
- `deno test -A server/` · `deno test -A server/juegos/` · `deno test -A server/clases/` · `deno test -A server/*_test.ts`
- `deno check server/main.ts server/**/*.ts` · `deno lint server/`
- `cd tests/calidad && npm run calidad` (en la rama y en `main`, para comparar)
- `node ai-specs/scripts/sincronizar-espejos.mjs` y `deno test -A server/espejos_agentes_test.ts`
- `bash tests/e2e/correr.sh --datos <copia del repo de datos> …` (21 pruebas de las tres carpetas) y las que fallaron,
  otra vez en `main`

## Resultados de pruebas
- Suite completa: 1137 pasaron, 0 fallaron, 6 omitidas (las de `actividades_test.ts`, que piden una copia real de
  datos). En `main`: 1134 pasaron, 0 fallaron, 6 omitidas; las 3 nuevas son `server/areas_test.ts`.
- Por carpeta: `server/juegos/` 669, `server/clases/` 345 + 6 omitidas, `server/` 123; las tres pasan solas.
- Tipos y lint: 0 errores (185 archivos).
- Calidad: 511 avisos en la rama contra 501 en `main`; los 10 de diferencia son de `p.html`, una página suelta que no
  está en git. Sin avisos nuevos en código.
- Archivos movidos: idénticos a los viejos salvo las rutas (revisado línea por línea).
- E2E en la rama: PASS actividades-datos, profe-horario, ingles-admin, examen-secundaria, rpg-ingles, ingles-alumno-diseno,
  login, portal, privacidad, juegos, categorias, clasicos, juegos-carga, juegos-tablero, login-despues; OMIT
  secundaria-clase y secundaria-clases (la copia no trae esas clases).
- E2E con falla en la rama y también en `main`, con la misma copia: material (orden de pestañas del profe), karts,
  brigada y futbolito (tiempos y cuadros por segundo de esta máquina). No dependen de rutas.
- Falla causada por el cambio y corregida: `e2e-portal` (la reescritura cambió el selector `href^="./"`). Vuelve a
  PASS.

## Verificación de estado
- No muta datos: las E2E corren sobre una copia del repo de datos; la original no se toca.
- Estado restaurado: No aplica.

## Resultado
- Estado Step 3: PASS
- Bloqueos: ninguno. Pendiente (paso 4): revisar GitHub Pages y `/salud` tras publicar.
