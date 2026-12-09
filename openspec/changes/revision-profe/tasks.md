## 0. Rama (OBLIGATORIO)

- [x] 0.1 Step 0: rama `feature/revision-profe` desde `main`

## 1. Reglas compartidas (TDD)

- [x] 1.1 Pruebas que fallan de la fórmula y el resumen (`server/clases/revision_test.ts`, parte de `comun/revision-datos.js`)
- [x] 1.2 `comun/revision-datos.js`: `FORMULA_FINAL`, `finalDe`, `resumenSemana`, `misionesDeSemana`

## 2. Servidor (TDD)

- [x] 2.1 Pruebas que fallan del servidor (`server/clases/revision_test.ts`): semana, estados, qué pide cada clase, guardar y
  leer, validaciones, 404, matriz 403, revisión vacía, campo `revision` de la alumna, prefijo en Postgres
- [x] 2.2 `server/clases/revision.ts`: `GET` y `PUT /profe/revision`; `revisiones/` en `PREFIJOS_INGLES` (`server/db.ts`);
  `todosLosElementos` en `server/clases/actividades.ts`
- [x] 2.3 `revision` en la lista de la alumna (`server/clases/actividades.ts`) y la ruta en `server/main.ts`

## 3. Página

- [x] 3.1 `clases/secundaria/secundaria-revision.js` y estilos: pestaña «📋 Revisión» perezosa, semanas, tarjetas por día, resumen,
  guardar, misiones con enlace a «📥 Entregas»; `clases/secundaria/secundaria.js` (pestaña y carga perezosa)
- [x] 3.2 La alumna: «✅ Revisado por el profe» en su fila y en la clase (`clases/secundaria/secundaria.js`,
  `clases/secundaria/secundaria-clase.js`, también en el resultado); `?v=` en `ingles.html`
- [x] 3.3 La alumna en su tablero: final de cada clase revisada y promedio final por materia en «📚 Mis materias», aviso
  «📝 El profe revisó N clases» en «🏠 Inicio» (`comun/secundaria-datos.js` con pruebas en
  `server/clases/secundaria_tablero_test.ts`, `clases/secundaria/secundaria-inicio.js`, `clases/secundaria/secundaria.css`)

## 4. Verificación (OBLIGATORIO)

- [x] 4.1 Revisar y actualizar pruebas existentes (OBLIGATORIO): E2E nueva `revision-profe` registrada en
  `tests/e2e/correr.sh` (fase `ingles`); revisar `secundaria-*`, `misiones`, `autoguardado-todo`, `peticiones`,
  `navegacion-dispositivos` e `ingles-admin`
- [x] 4.2 Ejecutar pruebas y verificar estado (OBLIGATORIO): suite Deno y E2E (`revision-profe`, `secundaria-*`,
  `misiones`, `autoguardado-todo`, `peticiones`, `navegacion-dispositivos`, `ingles-admin`) con puertos 9181/9182 (9081/9082 ocupados), copia
  temporal de datos y, para Postgres, el PostgREST falso (`tests/e2e/lib/postgrest-falso.ts`, solo `stald_test_*`);
  reporte `openspec/changes/revision-profe/reports/2026-10-26-step-4.2-pruebas-y-verificacion.md`
- [x] 4.3 Verificación manual — EL AGENTE EJECUTA (OBLIGATORIO): con Playwright y `curl`, marcar checklist, calificar,
  comentar, recargar, ver la calificación como alumna, 403 para no admin y 400/404 de casos inválidos; restaurar estado
  (borrar las revisiones de prueba)
- [x] 4.4 Actualizar documentación técnica (OBLIGATORIO): `docs/backend-standards.md`, `docs/data-model.md`,
  `docs/frontend-standards.md`, `docs/pruebas.md` y `privacidad.html`
- [x] 4.5 `openspec validate revision-profe --strict`, `verificador-pruebas` y `revisor-solo-lectura`
- [ ] 4.6 Verificación en producción tras el merge — EL AGENTE EJECUTA (OBLIGATORIO), solo lectura: `/salud`,
  `/profe/revision` sin sesión responde 401 y los `?v=` nuevos se sirven

## 5. Cierre

- [ ] 5.1 `openspec archive revision-profe` cuando el profe lo pruebe en su celular (consolida el delta en `openspec/specs/`)
