## 0. Rama (OBLIGATORIO)
- [x] 0.1 `feature/separar-juegos-y-clases`

## 1. Pruebas (OBLIGATORIO)
- [x] 1.1 `server/areas_test.ts`: juegos y clases no se importan entre sí, lo compartido no depende de ellos y las
  páginas siguen en la raíz cargando desde `clases/` (en rojo primero: `auth.ts` usaba un tipo de Juegos y una prueba
  de Inglés importaba `juegos.ts`)
- [x] 1.2 Pruebas que dependían del orden de los archivos: `interruptores_main_test.ts` limpia las variables que dejan
  otras pruebas de `main`; `actividades_test.ts` solo corre con una copia real del repo de datos

## 2. Movimiento
- [x] 2.1 `ingles/` → `clases/ingles/`; `ingles/secundaria*` → `clases/secundaria/`; las páginas se quedan en la raíz
- [x] 2.2 `server/` → `server/juegos/` y `server/clases/` (módulos y pruebas); lo compartido se queda en `server/`
- [x] 2.3 `tests/e2e/` → `clases/`, `juegos/` y `plataforma/`; `correr.sh` encuentra cada prueba por nombre
- [x] 2.4 `herramientas/` → `herramientas/clases/` y `herramientas/juegos/`
- [x] 2.5 `Cuenta` (cuenta de Supabase Auth) pasa a `server/auth.ts`; `server/juegos/jugadores.ts` la reexporta
- [x] 2.6 Referencias: imports, rutas a la raíz, `tests/calidad`, docs, specs vivas, cambios abiertos y skills
  (`ai-specs` + `node ai-specs/scripts/sincronizar-espejos.mjs`)

## 3. Pruebas y verificación de estado (OBLIGATORIO) — EL AGENTE EJECUTA
- [x] 3.1 Suite, tipos, lint, calidad y E2E de las tres áreas; reporte
  `reports/2026-12-09-step-3-pruebas-y-verificacion.md`

## 4. Verificación manual (OBLIGATORIO) — EL AGENTE EJECUTA
- [ ] 4.1 Tras publicar: `ingles.html`, `secundaria.html`, `juegos.html`, scripts de `clases/` y el PDF nuevo responden
  200 en GitHub Pages; `/salud` en verde

## 5. Documentación (OBLIGATORIO)
- [x] 5.1 `README.md` (tabla de carpetas), `docs/backend-standards.md`, `docs/frontend-standards.md`, `docs/pruebas.md`,
  `openspec/config.yaml` y `openspec/project.md`
