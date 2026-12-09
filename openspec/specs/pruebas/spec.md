# pruebas Specification

## Purpose
TBD - created by archiving change pruebas-en-repo. Update Purpose after archive.
## Requirements
### Requirement: Pruebas unitarias en CI
El repo SHALL correr en GitHub Actions, en cada push a `main` y en cada pull request, las pruebas unitarias del
servidor (`deno test -A server/`), la revisión de tipos (`deno check server/main.ts`) y el lint
(`deno lint server/`). El workflow SHALL fallar si cualquiera de los tres falla y SHALL NOT usar secretos.

#### Scenario: PR con pruebas en verde
- **WHEN** se abre o actualiza un PR y las tres revisiones pasan
- **THEN** el check "Pruebas del servidor" queda en verde

#### Scenario: PR que rompe una prueba
- **WHEN** un cambio hace fallar una prueba, un tipo o una regla de lint
- **THEN** el check queda en rojo y el log muestra cuál falló

### Requirement: Pruebas E2E versionadas y reproducibles
Las pruebas E2E SHALL vivir en `tests/e2e/` sin rutas absolutas de una máquina. Su configuración SHALL venir de
variables de entorno con valores por omisión. Las capturas y salidas SHALL escribirse en `tests/e2e/salida/`,
ignorada por git. El repo SHALL NOT contener datos del repo privado, correos que no sean `@example.com` ni llaves.

#### Scenario: Correr las E2E en local
- **WHEN** alguien corre `tests/e2e/correr.sh --datos <copia del repo privado> [pruebas…]`
- **THEN** se copia la carpeta de datos (la original no se modifica), se levantan el servidor y los estáticos en
  los puertos indicados, se corren las pruebas, se imprime un resumen PASS/FAIL por prueba, y al final se apagan
  los servidores y se borra la copia

#### Scenario: Sin carpeta de datos
- **WHEN** se corre `correr.sh` sin `--datos` o con una ruta que no existe
- **THEN** termina con código distinto de cero y un mensaje claro, sin levantar servidores

#### Scenario: Prueba desconocida
- **WHEN** se pide una prueba que no existe
- **THEN** termina con código distinto de cero y lista las pruebas disponibles

#### Scenario: Pruebas que necesitan Postgres de prueba
- **WHEN** se piden pruebas que solo funcionan con Postgres (`grupos`, `ingles-pro`) sin `--pg`
- **THEN** se marcan como OMITIDAS en el resumen, con el motivo

#### Scenario: Modo Postgres de prueba
- **WHEN** se corre con `--pg` y `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` en el entorno
- **THEN** el servidor usa `STALD_TABLAS=stald_test_` (nunca `stald_`), los datos se migran a esas tablas antes de
  cada fase, y al terminar (también si falla o se interrumpe) las tablas `stald_test_*` quedan vacías

#### Scenario: Tablas de prueba en uso
- **WHEN** se corre con `--pg` y `stald_test_*` ya tiene filas (otra corrida podría estar usándolas)
- **THEN** termina con código distinto de cero sin tocar las tablas, salvo que se pase `--pg-vaciar`

### Requirement: Sesión de prueba en E2E
Las E2E SHALL autenticarse con la sesión de prueba (`localStorage.stald_sesion_prueba = {email, token:'prueba:'+email}`
en el navegador y `Authorization: Bearer prueba:<correo>` en las llamadas directas), que el servidor acepta solo
cuando corre con `ROWS_FIXTURE`. Las pruebas de juegos SHALL seguir pasando cuando termine la transición del
inicio de sesión (`LOGIN_TRANSICION_HASTA` en el pasado).

#### Scenario: Juegos después de la transición
- **WHEN** el servidor corre con `LOGIN_TRANSICION_HASTA` en el pasado
- **THEN** las E2E de juegos siguen entrando con la sesión de prueba

### Requirement: Pruebas que no dependen del calendario
El servidor de pruebas SHALL aceptar `HOY_FIJO` (solo con `ROWS_FIXTURE`) para fijar el día. `correr.sh` SHALL
usar por omisión el día con el que se escribieron las E2E. En producción `HOY_FIJO` SHALL NOT tener efecto.

#### Scenario: Pasa una semana
- **WHEN** se corren las E2E días después de escribirlas
- **THEN** los resultados son los mismos, porque el servidor de pruebas usa el día fijo

### Requirement: Pruebas de integración con contenido real
`correr.sh` SHALL correr `server/clases/actividades_test.ts` con la copia de datos, para que esas pruebas no queden
desactualizadas sin que nadie lo note.

#### Scenario: Contenido cambiado
- **WHEN** cambia el formato del contenido real y la prueba ya no coincide
- **THEN** la corrida de E2E lo marca como FAIL

### Requirement: Ayudante común para abrir páginas en E2E
Las pruebas E2E SHALL abrir las páginas del navegador con la sesión de prueba mediante el ayudante
`tests/e2e/lib/navegador.js` (`abrirPagina` y `urlDe`), en lugar de repetir en cada archivo la creación del contexto,
la inyección de `localStorage.stald_sesion_prueba`, el registro de errores JS y diálogos y la URL con `?api=`.
El ayudante SHALL permitir las variantes que usan las pruebas (claves viejas `stald_email` / `ingles_email`,
`window.__TIEMPO_JUEGOS`, scripts extra, viewport, opciones de contexto, manejo de diálogos y espera de un selector)
sin imponer valores que cambien lo que prueban. Migrar una prueba al ayudante SHALL NOT cambiar su número de
pasos `PASS`.

#### Scenario: Abrir Juegos con sesión de prueba
- **WHEN** una prueba llama `abrirPagina(b, { email: 'marisol@example.com', ruta: '/juegos.html', esperar: '[data-juego]', out })`
- **THEN** obtiene una página de 390×844 con `stald_sesion_prueba = { email, token: 'prueba:' + email }`, abierta en
  `/juegos.html?api=<API>`, con el catálogo visible, y cada error JS de la página agrega
  `FAIL error JS (marisol@example.com): <mensaje>` a `out`

#### Scenario: Sesión vieja y relojes acortados
- **WHEN** se pasan `viejo: true`, `ingles: true` y `tiempo: 0.2`
- **THEN** la página arranca además con `stald_email` e `ingles_email` iguales al `email` y con
  `window.__TIEMPO_JUEGOS = 0.2`

#### Scenario: Página sin sesión y sin navegar
- **WHEN** se llama `abrirPagina(b, { out, etiqueta: 'invitada' })` sin `email` ni `ruta`
- **THEN** la página queda en blanco, sin claves de sesión, lista para agregar rutas o escuchas y navegar con
  `p.goto(urlDe(...))` o a un enlace completo

#### Scenario: URL con query y hash
- **WHEN** se pide `urlDe('/ingles.html?modo=profe')` o `urlDe('/ingles.html#alumnos')`
- **THEN** se obtiene `<BASE>/ingles.html?modo=profe&api=<API>` y `<BASE>/ingles.html?api=<API>#alumnos`

#### Scenario: Migración sin cambiar lo que se prueba
- **WHEN** se corre la suite E2E completa antes y después de migrar las pruebas al ayudante
- **THEN** cada prueba migrada termina en verde con el mismo número de pasos `PASS` que en la línea base

### Requirement: E2E con selector de tema
Las pruebas E2E que abran 🧩 Completa y responde (`en-frases`) o 🔀 Ordena la oración (`en-ordena`) SHALL tocar
el tema «Todo» (`[data-tema="todo"]`) antes de esperar las preguntas, porque esos juegos piden el tema antes de
jugar (cambio `juegos-ingles-gramatica`).

#### Scenario: Lotería en sala abre Completa y responde
- **WHEN** `e2e-loteria-sala` abre `en-frases` en solitario
- **THEN** elige «Todo», aparecen las opciones y la prueba sigue hasta guardar el resultado y jugar Lotería en partida

### Requirement: Análisis de calidad reproducible
El repo SHALL incluir en `tests/calidad/`, con su propio `package.json` (sin dependencias en la raíz), un análisis de
calidad que se corre desde la terminal con `npm run calidad` y aplica las reglas equivalentes a las de SonarQube for
IDE que el proyecto atiende, identificadas con su clave de Sonar. SHALL cubrir el JS del navegador (`juegos/`,
`ingles/`, `comun/` y los `<script>` de los HTML de la raíz y de `juegos/`), el CSS (archivos `.css` y `<style>`) y
`server/*.ts`, e imprimir los avisos por regla y por archivo. SHALL respetar el comentario `NOSONAR` como SonarLint y
contar aparte los avisos así revisados. SHALL NOT modificar archivos ni fallar por tener avisos: es una medición.

#### Scenario: Medir la calidad
- **WHEN** alguien corre `npm install` y `npm run calidad` en `tests/calidad/`
- **THEN** ve el total de avisos, el conteo por regla de Sonar (p. ej. `S3358`, `css:S4666`, `Web:S6819`) y por
  archivo, y cuántos están marcados como revisados con `NOSONAR`

#### Scenario: Ver el detalle de una regla
- **WHEN** corre `node calidad.mjs --detalle --regla S2681 --contexto 1`
- **THEN** ve cada aviso de esa regla con archivo, línea, mensaje y las líneas de código alrededor

#### Scenario: Azar de juego revisado
- **WHEN** una línea con `Math.random()` lleva `// NOSONAR: azar de juego, no criptográfico`
- **THEN** su aviso `S2245` no cuenta en el total y aparece en «revisados con NOSONAR»

