#!/usr/bin/env bash
# Orquestador de las pruebas E2E (openspec: pruebas-en-repo). Funciona en Git Bash (Windows) y en Linux.
#
# Uso:  bash tests/e2e/correr.sh --datos <copia del repo privado de datos> [opciones] [prueba ...]
#   --datos <ruta>          carpeta del repo privado de datos (se copia; la original nunca se modifica)
#   --pg                    Inglés contra Postgres de prueba (tablas stald_test_*). Requiere SUPABASE_URL y
#                           SUPABASE_SERVICE_KEY en el entorno (nunca en archivos). Al terminar vacía stald_test_*.
#                           Sin llaves: SUPABASE_URL=http://127.0.0.1:8943 y el PostgREST falso de
#                           tests/e2e/lib/postgrest-falso.ts (en memoria; ver docs/pruebas.md).
#   --pg-vaciar             con --pg: vacía stald_test_* aunque ya tenga filas (si no, se detiene sin tocarlas)
#   --puerto-api <n>        puerto del servidor Deno (8817)
#   --puerto-web <n>        puerto de los estáticos (8795)
#   --transicion-terminada  el servidor corre con LOGIN_TRANSICION_HASTA=2026-01-01 en todas las fases
#   --hoy <AAAA-MM-DD|real> «hoy» del servidor de pruebas (HOY_FIJO; por omisión 2026-10-04, el día de las E2E)
#   --lista                 lista las pruebas y su fase, y sale
#   prueba ...              nombres cortos (poker, ingles-pro, ...); sin nombres corre todas
#
# Salidas en tests/e2e/salida/ (ignorada por git): <prueba>.out, capturas, servidor-*.log y resumen.txt.
# Sale con 0 si todas pasan (las OMITIDAS no cuentan como falla) y con 1 si alguna falla; 2 si los argumentos
# o el entorno no son válidos.
set -u

E2E=$(cd "$(dirname "$0")" && pwd)
RAIZ=$(cd "$E2E/../.." && pwd)
SALIDA=$E2E/salida
FIXTURE=$RAIZ/tests/fixtures/rows-fixture.json        # Secundaria y cuentas (Inglés ya no lee Notion)
ALUMNOS_EJEMPLO=$RAIZ/tests/fixtures/alumnos-ejemplo.json # alumnos y alumnas de ejemplo de Inglés (registro)
PUERTO_API=8817
PUERTO_WEB=8795
DATOS_ORIGEN=""
PG=0
PG_VACIAR=0
TRANSICION=""
TIEMPO_MAX=${TIEMPO_MAX:-600} # segundos por prueba
PEDIDAS=()

# Orden canónico: Inglés (comparten servidor), las que necesitan datos propios, plataforma y juegos, y al final
# la de login con la transición terminada.
ORDEN=(actividades-datos material alta-alumnos baja-ingles inicio-lunes segunda-oportunidad pronunciacion profe-grupo ruta-profe profe-diseno ingles-diseno-profe profe-horario ingles-admin presentar presentacion-cabe examen-secundaria secundaria-clases secundaria-clase secundaria-dashboard secundaria-adelantar misiones autoguardado ordenar-emparejar teoria-diagramas rpg-ingles misiones-ingles ingles-alumno-diseno navegacion-dispositivos autoguardado-todo revision-profe
  grupos ocultar-grupos ingles-pro
  login portal portal-diseno privacidad juegos categorias juegos-diseno juegos-ingles jugadores nick partidas enlace-sala juegos-recarga revancha
  conquian-estres clasicos fusion cultura-conocimiento sudoku dragon-run plataformas karts karts-puntos karts-vivo futbol futbol-en-linea futbolito-arena brigada futbolito billar golf puntos-tipo basta-rondas loteria-sala una-sala una-robo
  poker cartas-espanolas ajedrez clasicos-rapidos juegos-tablero ajustes-salas ritmo avatar-foto peticiones juegos-carga ranking-juegos salas-grandes mando emocion espectador
  login-despues)

# Fase = cómo se preparan datos y servidor:
#   ingles  copia limpia; con --pg, migrada a stald_test_*
#   grupos  solo --pg; la semana 2026-09-28 se asigna a grupo-1 (grupos y ocultar-grupos)
#   pro     solo --pg; copia y migración limpias
#   base    copia limpia, sin Postgres
#   despues sin Postgres y con LOGIN_TRANSICION_HASTA en el pasado
# Cada prueba vive en la carpeta de su área: clases/ (Inglés y Secundaria), juegos/ o plataforma/ (portal y login).
archivo_de() { # $1 = prueba → ruta relativa a tests/e2e, o nada si no existe
  local c
  for c in clases juegos plataforma; do [ -f "$E2E/$c/e2e-$1.js" ] && { echo "$c/e2e-$1.js"; return; }; done
}

fase_de() {
  case $1 in
    actividades-datos | material | alta-alumnos | baja-ingles | inicio-lunes | segunda-oportunidad | pronunciacion | profe-grupo | ruta-profe | profe-diseno | ingles-diseno-profe | profe-horario | ingles-admin | presentar | presentacion-cabe | examen-secundaria | secundaria-clases | secundaria-clase | secundaria-dashboard | secundaria-adelantar | misiones | autoguardado | ordenar-emparejar | teoria-diagramas | rpg-ingles | misiones-ingles | ingles-alumno-diseno | navegacion-dispositivos | autoguardado-todo | revision-profe) echo ingles ;;
    grupos | ocultar-grupos) echo grupos ;;
    ingles-pro) echo pro ;;
    login-despues) echo despues ;;
    *) echo base ;;
  esac
}
solo_pg() { [ "$1" = grupos ] || [ "$1" = pro ]; }

uso() { sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; }
error() { echo "ERROR: $*" >&2; exit 2; }

# «Hoy» del servidor de pruebas (openspec: pruebas-fecha-fija): las E2E se escribieron con este día.
HOY=2026-10-04

while [ $# -gt 0 ]; do
  case $1 in
    --datos) DATOS_ORIGEN=${2:-}; shift 2 ;;
    --pg) PG=1; shift ;;
    --pg-vaciar) PG_VACIAR=1; shift ;;
    --puerto-api) PUERTO_API=${2:-}; shift 2 ;;
    --puerto-web) PUERTO_WEB=${2:-}; shift 2 ;;
    --transicion-terminada) TRANSICION=2026-01-01; shift ;;
    --hoy) HOY=${2:-}; [ "$HOY" = real ] && HOY=; shift 2 ;;
    --lista) for t in "${ORDEN[@]}"; do printf '%-22s %s\n' "$t" "$(fase_de "$t")"; done; exit 0 ;;
    -h | --help) uso; exit 0 ;;
    -*) uso; error "opción desconocida: $1" ;;
    *) n=${1#e2e-}; n=${n%.js}; PEDIDAS+=("$n"); shift ;;
  esac
done

# --- Validaciones (antes de levantar nada) ---
[ -n "$DATOS_ORIGEN" ] || { uso; error "falta --datos <copia del repo privado de datos>"; }
[ -d "$DATOS_ORIGEN" ] || error "no existe la carpeta de datos: $DATOS_ORIGEN"
[ -f "$DATOS_ORIGEN/alumnos.json" ] && [ -d "$DATOS_ORIGEN/contenido" ] || error "$DATOS_ORIGEN no parece el repo de datos (falta alumnos.json o contenido/)"
DATOS_ORIGEN=$(cd "$DATOS_ORIGEN" && pwd)
case $PUERTO_API$PUERTO_WEB in *[!0-9]*) error "los puertos deben ser números" ;; esac
[ "$PUERTO_API" != "$PUERTO_WEB" ] || error "los puertos de API y estáticos deben ser distintos"
for n in ${PEDIDAS[@]+"${PEDIDAS[@]}"}; do
  [ -n "$(archivo_de "$n")" ] || error "prueba desconocida: $n. Disponibles: ${ORDEN[*]}"
done
[ -d "$E2E/node_modules/playwright" ] || error "falta Playwright: corre 'npm install' en tests/e2e (y 'npx playwright install chromium' si no tienes CHROME)"
if [ $PG = 1 ]; then
  [ -n "${SUPABASE_URL:-}" ] && [ -n "${SUPABASE_SERVICE_KEY:-}" ] || error "--pg requiere SUPABASE_URL y SUPABASE_SERVICE_KEY en el entorno"
  [ -z "${STALD_TABLAS:-}" ] || [ "$STALD_TABLAS" = stald_test_ ] || error "--pg solo usa STALD_TABLAS=stald_test_ (recibido: $STALD_TABLAS)"
  export STALD_TABLAS=stald_test_
fi
if command -v deno >/dev/null 2>&1; then DENO=(deno); else DENO=(npx -y deno); fi
PY=""
for c in python3 python; do if "$c" -c "import sys" >/dev/null 2>&1; then PY=$c; break; fi; done
[ -n "$PY" ] || error "falta Python 3 (sirve los estáticos con http.server)"
command -v curl >/dev/null 2>&1 || error "falta curl"

# Rutas nativas para Deno y Python en Windows (C:/...); en Linux quedan igual.
nativo() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else echo "$1"; fi; }

escucha() { # ¿hay algo escuchando en el puerto $1?
  if command -v netstat >/dev/null 2>&1 && command -v taskkill >/dev/null 2>&1; then
    netstat -ano | grep -E "[:.]$1 +[^ ]+ +LISTENING" >/dev/null
  else
    curl -s -o /dev/null --max-time 2 "http://127.0.0.1:$1/"
  fi
}
for p in "$PUERTO_API" "$PUERTO_WEB"; do escucha "$p" && error "el puerto $p ya está ocupado; elige otro con --puerto-api/--puerto-web"; done

API=http://127.0.0.1:$PUERTO_API
BASE=http://127.0.0.1:$PUERTO_WEB
mkdir -p "$SALIDA"
TMP_BASE=$(mktemp -d "${TMPDIR:-/tmp}/stald-e2e.XXXXXX")
COPIA=$TMP_BASE/datos
PIDS=()

# --- Servidores ---
matar_puerto() {
  local pid
  if command -v taskkill >/dev/null 2>&1; then
    for pid in $(netstat -ano | grep -E "[:.]$1 +[^ ]+ +LISTENING" | awk '{print $5}' | sort -u); do
      taskkill //F //T //PID "$pid" >/dev/null 2>&1
    done
  elif command -v fuser >/dev/null 2>&1; then
    fuser -k "$1/tcp" >/dev/null 2>&1
  elif command -v lsof >/dev/null 2>&1; then
    pid=$(lsof -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null); [ -z "$pid" ] || kill $pid 2>/dev/null
  fi
}
apagar() {
  local p
  for p in ${PIDS[@]+"${PIDS[@]}"}; do kill "$p" 2>/dev/null; done
  PIDS=()
  matar_puerto "$PUERTO_API"; matar_puerto "$PUERTO_WEB"
  for _ in 1 2 3 4 5 6 7 8 9 10; do escucha "$PUERTO_API" || escucha "$PUERTO_WEB" || return 0; sleep 1; done
  echo "AVISO: algún puerto sigue ocupado tras apagar" >&2
}
esperar() { # $1 = URL, $2 = nombre
  local i
  for i in $(seq 1 120); do curl -s -o /dev/null --max-time 2 "$1" && return 0; sleep 1; done
  echo "ERROR: $2 no respondió en 120 s ($1)" >&2; return 1
}
levantar() { # $1 = fase
  local fase=$1 hasta=$TRANSICION supa_url="" supa_key=""
  [ "$fase" = despues ] && hasta=2026-01-01
  if [ $PG = 1 ] && { [ "$fase" = ingles ] || solo_pg "$fase"; }; then supa_url=$SUPABASE_URL; supa_key=$SUPABASE_SERVICE_KEY; fi
  (cd "$RAIZ" && exec env DATA_DIR="$(nativo "$COPIA")" ROWS_FIXTURE="$(nativo "$FIXTURE")" \
    SUPER_ADMIN_EMAIL=admin@example.com PERMITIR_HOY=1 PORT="$PUERTO_API" \
    SUPABASE_URL="$supa_url" SUPABASE_SERVICE_KEY="$supa_key" SUPABASE_PUBLISHABLE_KEY= \
    STALD_TABLAS=stald_test_ LOGIN_TRANSICION_HASTA="$hasta" HOY_FIJO="$HOY" NOTION_TOKEN= GITHUB_TOKEN= \
    "${DENO[@]}" run -A server/main.ts) > "$SALIDA/servidor-$fase.log" 2>&1 &
  PIDS+=($!)
  # http.server con cola de conexiones de 128 (la de omisión es 5): con 4 páginas abriendo a la vez (revancha), Windows
  # rechazaba conexiones y algunos scripts no llegaban (openspec: juegos-diseno-rpg).
  "$PY" -c 'import functools, http.server as h, sys
class S(h.ThreadingHTTPServer): request_queue_size = 128
S(("127.0.0.1", int(sys.argv[1])), functools.partial(h.SimpleHTTPRequestHandler, directory=sys.argv[2])).serve_forever()' \
    "$PUERTO_WEB" "$(nativo "$RAIZ")" > "$SALIDA/estaticos.log" 2>&1 &
  PIDS+=($!)
  esperar "$API/salud" "el servidor" && esperar "$BASE/index.html" "los estáticos"
}

# --- Postgres de prueba (solo stald_test_*) ---
pg() { # $1 = método, $2 = ruta REST, $3 = cuerpo opcional
  curl -s -X "$1" "${SUPABASE_URL%/}/rest/v1/$2" -H "apikey: $SUPABASE_SERVICE_KEY" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_KEY" -H "Content-Type: application/json" ${3:+-d "$3"}
}
limpiar_pg() {
  pg DELETE "stald_test_inscripciones?alumno=neq.__" >/dev/null
  pg DELETE "stald_test_grupos?id=neq.__" >/dev/null
  pg DELETE "stald_test_docs?path=neq.__" >/dev/null
}
filas_pg() { # cuántas filas quedan en stald_test_* (máx. 1 por tabla)
  local t c total=0
  for t in docs:path grupos:id inscripciones:alumno; do
    c=$(pg GET "stald_test_${t%%:*}?select=${t##*:}&limit=1" | grep -o '{' | wc -l)
    total=$((total + c))
  done
  echo $total
}

# --- Datos ---
preparar() { # $1 = fase
  rm -rf "$COPIA" && mkdir -p "$COPIA" && cp -r "$DATOS_ORIGEN/." "$COPIA/" && rm -rf "$COPIA/.git"
  # Las pruebas parten de cero: sin resultados del profe ni del examen del viernes 2026-10-02. Se borra antes de
  # superponer el contenido de prueba, que sí puede traer resultados de ejemplo del profe.
  [ -d "$COPIA/resultados" ] && find "$COPIA/resultados" -name profe.json -delete
  rm -f "$COPIA"/resultados/examen-2026-10-02/*.json
  # La ruta propia del profe sale solo del contenido de prueba (tests/fixtures/datos/contenido/profe, fechas coherentes
  # con HOY_FIJO 2026-10-04), nunca de la real, que cambia de fechas (openspec: fix-e2e-rpg).
  rm -rf "$COPIA/contenido/profe"
  # Contenido de prueba del repo (tests/fixtures/datos, solo datos de ejemplo): se superpone antes de arrancar el
  # servidor, que carga la copia en memoria una sola vez (MemoryStore.fromDir).
  cp -r "$RAIZ/tests/fixtures/datos/." "$COPIA/"
  # Inglés ya no lee Notion (openspec: cierre-tecnico, fase 2): las personas de ejemplo (@example.com) entran por el
  # registro. Se combinan con el alumnos.json de la copia: solo se agregan los correos que falten; nunca se pisan ni se
  # borran las entradas de la copia.
  "$PY" - "$(nativo "$COPIA")/alumnos.json" "$(nativo "$ALUMNOS_EJEMPLO")" <<'PY' || return 1
import json, sys
destino, ejemplo = sys.argv[1], sys.argv[2]
try:
    with open(destino, encoding="utf-8") as f:
        registro = json.load(f)
except FileNotFoundError:
    registro = {}
with open(ejemplo, encoding="utf-8") as f:
    for correo, alumno in json.load(f).items():
        registro.setdefault(correo, alumno)  # nunca pisa una entrada de la copia
with open(destino, "w", encoding="utf-8") as f:
    json.dump(registro, f, ensure_ascii=False, indent=2)
PY
  if [ "$1" = grupos ]; then
    "$PY" - "$(nativo "$COPIA")/contenido/semanas/2026-09-28.json" <<'PY'
import json, sys
p = sys.argv[1]
d = json.load(open(p, encoding="utf-8"))
d["grupos"] = ["grupo-1"]
json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False)
PY
  fi
  if [ $PG = 1 ] && { [ "$1" = ingles ] || solo_pg "$1"; }; then
    limpiar_pg
    (cd "$RAIZ" && "${DENO[@]}" run -A herramientas/clases/migrar-ingles.ts --datos "$(nativo "$COPIA")") > "$SALIDA/migracion-$1.log" 2>&1 ||
      { echo "ERROR: falló la migración a stald_test_* (ver salida/migracion-$1.log)" >&2; return 1; }
    pg POST stald_test_grupos '{"id":"grupo-1","nombre":"Grupo 1","orden":0}' >/dev/null
  fi
}

# stald_test_* es compartida: si ya tiene filas, otra corrida podría estar usándola. No se toca sin --pg-vaciar.
if [ $PG = 1 ] && [ $PG_VACIAR = 0 ] && [ "$(filas_pg)" != 0 ]; then
  rm -rf "$TMP_BASE"
  error "stald_test_* ya tiene filas (¿otra corrida en curso?). Si son restos de una corrida cortada, repite con --pg-vaciar"
fi

cerrar() {
  apagar
  if [ $PG = 1 ]; then
    limpiar_pg
    echo "stald_test_* al terminar: $(filas_pg) filas" | tee -a "$SALIDA/resumen.txt"
  fi
  rm -rf "$TMP_BASE"
}
trap cerrar EXIT
trap 'exit 130' INT TERM

# --- Corrida ---
correr() { # $1 = prueba
  local n=$1 out=$SALIDA/$1.out rc p f estado
  local max=$TIEMPO_MAX
  [ "$n" = karts-vivo ] && max=$((TIEMPO_MAX + 960)) # karts-copa-en-sala: la copa en sala corre 4 carreras de ≈ 35 s; karts-salida-y-puntos: 2 salas más; karts-copa-espacio y karts-copa-reinos: fps y salas en sus pistas (+300); karts-puntos-copas: carrera 1 de la Copa Reinos en sala (+120)
  [ "$n" = navegacion-dispositivos ] && max=$((TIEMPO_MAX + 600)) # 8 tareas × 5 tamaños, anchos, teclado y enlaces profundos (openspec: navegacion-dispositivos)
  [ "$n" = karts ] && max=$((TIEMPO_MAX + 1140)) # karts-copa-espacio: 4 pistas espaciales (vuelta, caída, fps) y la Copa del Espacio (+480); karts-copa-reinos: 4 pistas con interiores (+420); karts-puntos-copas: carrera 1 de las 4 copas con recarga (+240)
  (cd "$E2E" && BASE=$BASE API=$API DATA="$(nativo "$COPIA")" SALIDA="$(nativo "$SALIDA")" \
    timeout "$max" node "$(archivo_de "$n")") > "$out" 2>&1
  rc=$?
  p=$(grep -c '^PASS' "$out"); f=$(grep -cE '^FAIL|ERROR' "$out")
  # OMIT: la prueba sale con 0 y avisa que le faltan datos (p. ej. pronunciacion sin ruta del profe); no cuenta como falla.
  if [ $rc = 0 ] && [ "$f" = 0 ] && [ "$p" = 0 ] && grep -q '^OMIT' "$out"; then estado=OMIT; OMITIDAS=$((OMITIDAS + 1)); TOTAL=$((TOTAL - 1)) # omitida: no cuenta como corrida
  elif [ $rc = 0 ] && [ "$f" = 0 ]; then estado=PASS; else estado=FAIL; FALLAS=$((FALLAS + 1)); fi
  printf '%-5s %-22s pasos PASS=%-3s FAIL=%-3s salida=%s\n' "$estado" "$n" "$p" "$f" "$rc" | tee -a "$SALIDA/resumen.txt"
  [ $estado != FAIL ] || grep -E '^FAIL|ERROR' "$out" | cut -c1-220 | sed 's/^/        /' | tee -a "$SALIDA/resumen.txt"
}

SELECCION=()
for t in "${ORDEN[@]}"; do
  if [ ${#PEDIDAS[@]} = 0 ]; then SELECCION+=("$t"); else
    for n in "${PEDIDAS[@]}"; do [ "$n" = "$t" ] && SELECCION+=("$t"); done
  fi
done

: > "$SALIDA/resumen.txt"
echo "== E2E $(date '+%Y-%m-%d %H:%M') · hoy del servidor ${HOY:-real} · API $API · estáticos $BASE · Postgres de prueba: $([ $PG = 1 ] && echo sí || echo no)" | tee -a "$SALIDA/resumen.txt"
FALLAS=0; OMITIDAS=0; TOTAL=0; ACTUAL=""
for t in "${SELECCION[@]}"; do
  fase=$(fase_de "$t")
  if solo_pg "$fase" && [ $PG = 0 ]; then
    printf '%-5s %-22s requiere --pg (Postgres de prueba)\n' OMIT "$t" | tee -a "$SALIDA/resumen.txt"
    OMITIDAS=$((OMITIDAS + 1)); continue
  fi
  if [ "$fase" != "$ACTUAL" ] || solo_pg "$fase"; then
    apagar
    echo "-- fase $fase" | tee -a "$SALIDA/resumen.txt"
    preparar "$fase" && levantar "$fase" || { echo "ERROR: no se pudo preparar la fase $fase" | tee -a "$SALIDA/resumen.txt"; exit 1; }
    ACTUAL=$fase
  fi
  TOTAL=$((TOTAL + 1))
  correr "$t"
done
echo "== Total: $TOTAL corridas, $((TOTAL - FALLAS)) PASS, $FALLAS FAIL, $OMITIDAS omitidas" | tee -a "$SALIDA/resumen.txt"
[ $FALLAS = 0 ]
