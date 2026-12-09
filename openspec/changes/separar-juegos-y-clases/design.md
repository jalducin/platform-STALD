## Contexto

Ni juegos ni clases se importan entre sí en el servidor: los dos usan solo lo compartido. Eso permite separarlos sin
tocar lógica.

## Decisiones

- **Servidor dentro de `server/`** (`server/juegos/`, `server/clases/`) y no en `juegos/server/`: Deno Deploy y la CI
  apuntan a `server/main.ts` y a `server/`, y así no cambia su configuración. Tampoco se publica código del servidor como
  parte de las carpetas de páginas.
- **Lo compartido se queda en `server/`**: `main.ts`, `auth`, `contrasena`, `rows`, `db`, `store`, `cache`,
  `cache_ranking` (lo usan juegos y clases), `http_cache`, `interruptores`, `salud`, `vigilancia`, `motor` (fechas, que
  también usan los juegos), `perfil` y los dobles de prueba (`test_datos`, `test_postgrest`).
- **Pruebas junto a su módulo**: una prueba va a la carpeta del módulo que importa. Las que pasan por `main.ts` o por
  `comun/` se clasifican por tema (las de Inglés y Secundaria a `clases/`). Las de sesión, caché e interruptores se
  quedan en `server/`.
- **`comun/` y `estilos/` no se mueven**: los cargan el portal, Inglés, Secundaria y Juegos.
- **Páginas en la raíz**: GitHub Pages las sirve por ruta; moverlas rompería las ligas que ya tienen los alumnos y
  alumnas.
- **Movimiento con `git mv` y reescritura automática** de rutas relativas (resueltas contra la ubicación vieja) y de
  rutas desde la raíz. Se revisan aparte las rutas a la raíz del repo (`new URL("../", …)`, `__dirname`).
- **Pruebas que dependían del orden**: con las carpetas nuevas, las pruebas de clases que pasan por `main.ts` corren
  antes que `interruptores_main_test.ts` y le dejaban variables (`SUPABASE_*`, `NOTION_TOKEN`). Esa prueba las limpia al
  empezar. `actividades_test.ts` solo corre con una copia real del repo de datos (con `contenido/semanas`), no con las
  carpetas mínimas que dejan otras pruebas en `DATA_DIR`.
