## ADDED Requirements

### Requirement: Repositorio separado por área
El repositorio SHALL guardar el código de Juegos y el de clases (Inglés y Secundaria) en carpetas separadas:
`juegos/`, `server/juegos/`, `tests/e2e/juegos/` y `herramientas/juegos/` para Juegos, y `clases/`, `server/clases/`,
`tests/e2e/clases/` y `herramientas/clases/` para las clases. Lo que usan las dos áreas SHALL quedar en `server/`,
`comun/` y `estilos/`. Un módulo de `server/juegos/` SHALL NOT importar uno de `server/clases/`, ni al revés. Las páginas
(`index.html`, `ingles.html`, `secundaria.html`, `juegos.html`) SHALL seguir en la raíz con la misma URL.

#### Scenario: Ligas de siempre
- **WHEN** un alumno o alumna abre `ingles.html`, `secundaria.html` o `juegos.html` con la liga que ya tenía
- **THEN** la página carga igual, con sus scripts y estilos desde `clases/` o `juegos/`

#### Scenario: Áreas independientes
- **WHEN** se revisan los imports de `server/juegos/` y `server/clases/`
- **THEN** ninguno apunta a la otra área; solo a `server/` (compartido)

#### Scenario: Pruebas por área
- **WHEN** se corre `deno test -A server/juegos/` o `deno test -A server/clases/`
- **THEN** pasan solas, y `deno test -A server/` corre todas

#### Scenario: E2E por nombre
- **WHEN** se corre `bash tests/e2e/correr.sh --datos <copia> karts secundaria-clase portal`
- **THEN** encuentra cada prueba en su carpeta (`juegos/`, `clases/`, `plataforma/`) sin escribir la carpeta
