// Backend de platform-STALD para Deno Deploy (sin Supabase).
// Variables: SUPER_ADMIN_EMAIL, NOTION_TOKEN (opcional: /data, historial de Notion, y la caída temporal de Secundaria), GITHUB_TOKEN, DATA_REPO (p. ej. jalducin/platform-STALD-data).
// Pruebas locales: DATA_DIR (carpeta con una copia del repo de datos) y ROWS_FIXTURE (filas simuladas; también activa
// el verificador falso de sesión `Bearer prueba:<correo>`, openspec: plataforma-login).
// Sesión: SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY (validar tokens), SUPABASE_SERVICE_KEY (enlace de acceso del admin),
// opcionales LOGIN_TRANSICION_HASTA (AAAA-MM-DD) y SITIO_URL (a dónde llevan los enlaces).
import { attachUsers, extractSecundariaRow, filterForEmail, type InglesRow, normalizeEmail, type SecundariaRow, type UserInfo } from "./rows.ts";
import { AMBITO_SECUNDARIA, handleActividades, handleProfe, handleSecundaria, visibleItems } from "./clases/actividades.ts";
import { armarPerfil } from "./perfil.ts";
import { handleJuegos, type Invitados, resolverJugador } from "./juegos/juegos.ts";
import { handleCambio, handleOlvide, handlePreparar, handleRestablecer } from "./contrasena.ts";
import { aplicarAlumnos, enBajaIngles, handleAlumnos, handleBajaIngles, handleSecundariaAlumno, inicioDe, leerRegistro, sinBajas } from "./clases/alumnos.ts";
import { type FilaSecundaria, filasSecundaria as armarFilasSecundaria, identidadSecundaria, slugsExclusivos } from "./clases/secundaria_registro.ts";
import { revisarSalud } from "./salud.ts";
import { ContenidoStore, respaldoPg } from "./clases/contenido.ts";
import { GitHubStore, MemoryStore, type Store } from "./store.ts";
import { createDb, PgStore, PREFIJO_JUEGOS, PREFIJOS_INGLES, v as pgv } from "./db.ts";
import { crearLectorInterruptores, escribirInterruptor } from "./interruptores.ts";
import { ahoraIso, mxToday, slugAlumno } from "./motor.ts";
import { grupoDe, grupoInfo, grupoOcultoAdmin, handleGrupos } from "./clases/grupos.ts";
import { configPublica, generarEnlace, handleEnlace, listarCuentas, LOGIN_TRANSICION_HASTA, type Quien, quienEs } from "./auth.ts";
import { handleRegistroJuegos } from "./juegos/registro.ts";
import type { Cuenta } from "./auth.ts";
import { handleResumen } from "./clases/resumen.ts";
import { crearMemo, unaALaVez } from "./cache.ts";
import { aplicarCacheHttp, politicaCache } from "./http_cache.ts";
import { type DepsGamificacion, handleGamificacion, handleProfeGamificacion, rankingVisible } from "./clases/gamificacion.ts";
import { type DepsMisiones, handleMisiones, hayMisionesVisibles, pasosEntregados, handlePractica, handleProfeEntregas, type PersonaMision } from "./clases/misiones.ts";
import { alumnasSecundaria } from "./clases/secundaria_registro.ts";
import { aplicarRetencion, aplicarRetencionBorradores, CRON_RETENCION } from "./clases/retencion_entregas.ts";
import { armarPanel, handlePanel, type PartesPanel } from "./clases/panel.ts";
import { type DepsRevision, handleRevision } from "./clases/revision.ts";

const NOTION_VERSION = "2022-06-28";
const SECUNDARIA_DB_ID = "3831c6b4f8b5817ba701ed689f825cf0"; // 📖 Clases
const env = (k: string) => Deno.env.get(k) || "";

// Supabase Realtime para salas (openspec: salas-realtime). Sin las tres variables, las salas usan sondeo.
const realtime = env("SUPABASE_URL") && env("SUPABASE_PUBLISHABLE_KEY") && env("SUPABASE_SERVICE_KEY")
  ? { url: env("SUPABASE_URL").replace(/\/$/, ""), publica: env("SUPABASE_PUBLISHABLE_KEY"), servicio: env("SUPABASE_SERVICE_KEY") }
  : undefined;

// ---------- Notion ----------
// deno-lint-ignore no-explicit-any
async function queryDatabase(dbId: string): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const pages: any[] = [];
  let cursor: string | undefined = undefined;
  do {
    const body: Record<string, unknown> = { page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    const res = await fetch(`https://api.notion.com/v1/databases/${dbId}/query`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${env("NOTION_TOKEN")}`, "Notion-Version": NOTION_VERSION, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`notion_${res.status}`);
    const j = await res.json();
    pages.push(...j.results);
    cursor = j.has_more ? j.next_cursor : undefined;
  } while (cursor);
  return pages;
}

// Usuarios de Notion en caché 10 min (openspec: cache-estabilidad): cada carga de filas resolvía a cada persona.
const memoUsuarios = crearMemo<UserInfo>({ ttlMs: 10 * 60_000, max: 2000 });
function resolveUser(userId: string): Promise<UserInfo> {
  return memoUsuarios.get(userId, () => resolveUserNotion(userId));
}

async function resolveUserNotion(userId: string): Promise<UserInfo> {
  try {
    const res = await fetch(`https://api.notion.com/v1/users/${userId}`, {
      headers: { "Authorization": `Bearer ${env("NOTION_TOKEN")}`, "Notion-Version": NOTION_VERSION },
    });
    if (!res.ok) return { email: null, name: null };
    const u = await res.json();
    return { email: u?.person?.email ? normalizeEmail(String(u.person.email)) : null, name: u?.name ? String(u.name) : null };
  } catch {
    return { email: null, name: null };
  }
}

// Filas de Notion por base en caché 60 s, con single-flight y la última copia hasta 10 min si Notion falla
// (openspec: cache-estabilidad). Antes, cada /perfil, /ingles/data, /ingles/actividades… consultaba la base completa.
// Se entrega una copia: quien la recibe puede modificar sus filas sin tocar la guardada. Marcar «Completado» la borra.
// deno-lint-ignore no-explicit-any
const memoFilas = crearMemo<any[]>({ ttlMs: 60_000, staleMs: 10 * 60_000 });
async function loadRows<T extends { userIds: string[]; userEmails: string[]; userNames: string[] }>(
  dbId: string,
  // deno-lint-ignore no-explicit-any
  extract: (page: any) => T,
  fixtureKey: "secundaria",
): Promise<T[]> {
  const filas = await memoFilas.get(fixtureKey, async () => {
    if (env("ROWS_FIXTURE")) return JSON.parse(await Deno.readTextFile(env("ROWS_FIXTURE")))[fixtureKey] as T[];
    const rows = (await queryDatabase(dbId)).map(extract);
    const ids = Array.from(new Set(rows.flatMap((r) => r.userIds)));
    const infos = await Promise.all(ids.map(resolveUser));
    return attachUsers(rows, new Map(ids.map((id, i) => [id, infos[i]])));
  });
  return structuredClone(filas) as T[];
}

// Cuentas de acceso para la vista de jugadores del admin (openspec: jugadores-admin): Supabase Auth con la llave de
// servicio, 60 s en memoria; en pruebas, la clave `cuentas` de ROWS_FIXTURE.
let cacheCuentas: { t: number; v: Cuenta[] } | null = null;
async function cuentas(): Promise<Cuenta[]> {
  if (env("ROWS_FIXTURE")) return (JSON.parse(await Deno.readTextFile(env("ROWS_FIXTURE"))).cuentas ?? []) as Cuenta[];
  if (!env("SUPABASE_URL") || !env("SUPABASE_SERVICE_KEY")) return [];
  if (cacheCuentas && Date.now() - cacheCuentas.t < 60_000) return cacheCuentas.v;
  const v = await listarCuentas({ supabaseUrl: env("SUPABASE_URL"), serviceKey: env("SUPABASE_SERVICE_KEY") });
  cacheCuentas = { t: Date.now(), v };
  return v;
}

// Filas de Inglés: solo los alumnos y alumnas del registro (alumnos.json). Inglés ya no lee Notion
// (openspec: cierre-tecnico, fase 2) y Secundaria tampoco (openspec: secundaria-sin-notion, filasSecundaria).
// Es la identidad completa (incluye bajas de Inglés): portal, Juegos y contraseña la usan tal cual.
async function filasIngles(): Promise<InglesRow[]> {
  return aplicarAlumnos([], await leerRegistro(await getStore()));
}
// Solo quienes siguen en Inglés (openspec: ingles-baja-alumno): tablero, resumen y actividades de Inglés.
async function filasInglesActivas(): Promise<InglesRow[]> {
  return aplicarAlumnos([], sinBajas(await leerRegistro(await getStore())));
}
// ¿Esa persona está dada de baja de Inglés? (nunca el admin)
async function deBajaIngles(email: string, admin: string): Promise<boolean> {
  return !!email && email !== admin && enBajaIngles(await leerRegistro(await getStore()), email);
}

// Identidad de Secundaria (openspec: secundaria-sin-notion): entradas de alumnos.json (registro completo, también con
// baja de Inglés) con `secundaria: true` o con su slug en `alumnos` de alguna clase visible de Secundaria. Caída
// temporal: si nadie tiene Secundaria, filas de Notion (con NOTION_TOKEN o ROWS_FIXTURE; si no, ninguna; si fallan,
// ninguna) y aviso en el log como mucho cada 10 min. Seguimiento: quitar la caída.
const ultimoAvisoSecundaria = new Map<string, number>(); // por mensaje (son dos fijos)
function avisoSecundaria(msg: string) {
  if (Date.now() - (ultimoAvisoSecundaria.get(msg) ?? 0) < 10 * 60_000) return;
  ultimoAvisoSecundaria.set(msg, Date.now());
  console.warn(msg);
}
const filasNotionSecundaria = (): Promise<SecundariaRow[]> =>
  env("NOTION_TOKEN") || env("ROWS_FIXTURE") ? loadRows(SECUNDARIA_DB_ID, extractSecundariaRow, "secundaria") : Promise.resolve([]);
async function filasSecundaria(): Promise<FilaSecundaria[]> {
  return await armarFilasSecundaria({
    registro: async () => leerRegistro(await getStore()),
    // Clases visibles de Secundaria (la misma caché de 60 s que /secundaria/actividades): sus `alumnos` dan acceso.
    exclusivos: async () => slugsExclusivos((await visibleItems(await getStore(), mxToday(), AMBITO_SECUNDARIA)).items),
    notion: filasNotionSecundaria, avisar: avisoSecundaria,
  });
}
// Slug con el que ya estaban sus resultados de Secundaria (primer nombre en Notion), para guardarlo al marcarla.
async function slugPrevioSecundaria(correo: string): Promise<string | null> {
  return identidadSecundaria(await filasNotionSecundaria(), correo)?.slug ?? null;
}

// ---------- HTTP ----------
function corsHeaders(extra: Record<string, string> = {}): Headers {
  const h = new Headers();
  h.set("Access-Control-Allow-Origin", "*");
  h.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  h.set("Access-Control-Allow-Headers", "content-type, authorization"); // authorization: sesión (plataforma-login)
  h.set("Access-Control-Max-Age", "86400"); // el navegador recuerda la verificación previa un día (openspec: ahorro-peticiones)
  h.set("Cache-Control", "no-store, no-cache, must-revalidate");
  for (const [k, v] of Object.entries(extra)) h.set(k, v);
  return h;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders({ "Content-Type": "application/json" }) });
}

let storePromise: Promise<Store> | null = null;
function baseStore(): Promise<Store> {
  if (!storePromise) {
    storePromise = env("DATA_DIR")
      ? MemoryStore.fromDir(env("DATA_DIR"))
      : Promise.resolve(new ContenidoStore(new GitHubStore(env("DATA_REPO"), env("GITHUB_TOKEN")), { repo: env("DATA_REPO"), token: env("GITHUB_TOKEN"), respaldo: db ? respaldoPg(db) : null }));
  }
  return storePromise;
}

// Postgres de Inglés (openspec: ingles-grupos): se usa cuando hay llaves y la migración dejó la marca meta/migrado.
// STALD_TABLAS elige el prefijo (las pruebas E2E usan stald_test_). Sin marca, todo sigue en GitHub como antes.
const db = env("SUPABASE_URL") && env("SUPABASE_SERVICE_KEY")
  ? createDb({ url: env("SUPABASE_URL"), key: env("SUPABASE_SERVICE_KEY"), prefijo: env("STALD_TABLAS") || "stald_" })
  : null;
// Marcas de migración (se revisan cada 60 s): meta/migrado → Inglés; meta/migrado-juegos → juegos/
// (openspec: ingles-grupos, cierre-tecnico). Si no se pueden leer, se conserva lo último conocido.
// Single-flight (openspec: cache-estabilidad): al vencer, las peticiones simultáneas esperan una sola consulta.
let marcas: { t: number; ingles: boolean; juegos: boolean } | null = null;
const unaMarca = unaALaVez<{ ingles: boolean; juegos: boolean }>();
function leerMarcas(): Promise<{ ingles: boolean; juegos: boolean }> {
  if (!db) return Promise.resolve({ ingles: false, juegos: false });
  if (marcas && Date.now() - marcas.t < 60_000) return Promise.resolve(marcas);
  return unaMarca("marcas", consultarMarcas);
}
async function consultarMarcas(): Promise<{ ingles: boolean; juegos: boolean }> {
  try {
    const filas = await db!.select<{ path: string }>("docs", `path=like.${pgv("meta/migrado*")}&select=path`);
    marcas = { t: Date.now(), ingles: filas.some((f) => f.path === "meta/migrado"), juegos: filas.some((f) => f.path === "meta/migrado-juegos") };
  } catch (e) {
    console.error("marcas de migración:", e instanceof Error ? e.message : e);
    marcas = { t: Date.now(), ingles: marcas?.ingles ?? false, juegos: marcas?.juegos ?? false };
  }
  return marcas;
}
const inglesEnPg = async () => (await leerMarcas()).ingles;
let pgStore: { clave: string; store: PgStore } | null = null;
async function getStore(): Promise<Store> {
  const base = await baseStore();
  const m = await leerMarcas();
  const prefijos = [...(m.ingles ? PREFIJOS_INGLES : []), ...(m.juegos ? [PREFIJO_JUEGOS] : [])];
  if (!prefijos.length) return base;
  const clave = prefijos.join(",");
  if (!pgStore || pgStore.clave !== clave) pgStore = { clave, store: new PgStore(db!, base, prefijos) };
  return pgStore.store;
}

// Interruptores públicos (openspec: rpg-privacidad): `config/interruptores.json` en stald_docs (o en el almacén sin
// Postgres), con caché de 60 s y falla cerrada (todo apagado).
const depsInterruptores = { db, store: baseStore };
const leerInterruptores = crearLectorInterruptores(depsInterruptores);
// /config no espera a los interruptores (openspec: fix-e2e-rpg): de ella depende el inicio de sesión de cada página.
// Responde el último valor leído (≤ 60 s, o un poco más mientras se refresca en segundo plano). En frío (recién
// arrancado el servidor) sale sin `interruptores` y comun/interruptores.js pide GET /interruptores.
function conInterruptores(c: { status: number; body: Record<string, unknown> }): Record<string, unknown> {
  if (c.status !== 200) return c.body;
  const ultimo = leerInterruptores.ultimo();
  leerInterruptores().catch(() => {}); // refresca si venció; la falla ya se registra y deja todo apagado
  return ultimo ? { ...c.body, interruptores: ultimo } : c.body;
}

// Caché HTTP por ruta (openspec: cache-estabilidad, server/http_cache.ts): /config se puede guardar y el ranking
// responde 304 si no cambió; lo demás sigue no-store.
export async function handler(req: Request): Promise<Response> {
  return await aplicarCacheHttp(req, await atender(req), politicaCache(new URL(req.url).pathname));
}

async function atender(req: Request): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });
  const admin = normalizeEmail(env("SUPER_ADMIN_EMAIL"));

  // GET /config → configuración pública para comun/auth.js (sin sesión; openspec: plataforma-login).
  if (url.pathname.endsWith("/config")) {
    const c = configPublica({ ROWS_FIXTURE: env("ROWS_FIXTURE"), SUPABASE_URL: env("SUPABASE_URL"), SUPABASE_PUBLISHABLE_KEY: env("SUPABASE_PUBLISHABLE_KEY") });
    // Los interruptores públicos viajan aquí (openspec: fix-e2e-rpg): cada página ya pide /config, así que el enlace al
    // aviso de privacidad no cuesta otra petición. Solo booleanos conocidos y falla cerrada (leerInterruptores).
    return json(conInterruptores(c), c.status);
  }

  // GET /interruptores → qué piezas encendió el profe (sin sesión, solo booleanos; openspec: rpg-privacidad).
  if (url.pathname.endsWith("/interruptores")) {
    if (req.method !== "GET") return json({ error: "metodo_no_permitido" }, 405);
    return json(await leerInterruptores());
  }

  // Rutas sin identidad: /salud y la foto de avatar (la pide un <img>, sin encabezados).
  // /juegos/registro crea la cuenta de Juegos sin sesión previa (openspec: registro-directo-juegos).
  const sinIdentidad = url.pathname.endsWith("/salud") || url.pathname.endsWith("/juegos/registro") || url.pathname.endsWith("/auth/preparar") || url.pathname.endsWith("/auth/olvide") || /\/juegos\/foto\/[^/]+$/.test(url.pathname);
  // Quién hace la petición: correo verificado por la sesión o, en la transición, `?email=` (nunca el admin).
  const quien = sinIdentidad ? { ok: true as const, email: "", verificado: false } : await quienEs(req, {
    supabaseUrl: env("SUPABASE_URL"),
    publishableKey: env("SUPABASE_PUBLISHABLE_KEY"),
    admin,
    transicionHasta: env("LOGIN_TRANSICION_HASTA") || LOGIN_TRANSICION_HASTA,
    hoy: () => mxToday(),
    prueba: !!env("ROWS_FIXTURE"),
  });
  if (!quien.ok) return json({ error: quien.error }, quien.status);
  const email = quien.email;

  try {
    return await rutear(req, url, quien, email, admin);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "desconocido";
    console.error("error:", url.pathname, msg);
    // Límite de la API de GitHub agotado y sin copia en memoria (openspec: github-etag-cache).
    if (msg === "github_rate_limit") return json({ error: "mucho_trafico" }, 503);
    // Solo el admin ve el motivo (p. ej. «postgrest 500: …» o «Signal timed out.»), para diagnosticar desde su
    // captura sin abrir los registros; nunca alumnos ni alumnas (openspec: fix-ingles-admin).
    return json({ error: "upstream_error", ...(admin && email === admin ? { detalle: msg.slice(0, 200) } : {}) }, 500);
  }
}

// POST /juegos/registro → cuenta de Juegos con correo y apodo, sin validar el correo (openspec: registro-directo-juegos).
async function registroJuegos(req: Request, admin: string): Promise<Response> {
  const sitio = (env("SITIO_URL") || "https://jalducin.github.io/platform-STALD/").replace(/\/?$/, "/");
  return await handleRegistroJuegos(req, {
    store: await getStore(), admin, filasIngles, filasSecundaria,
    ahora: ahoraIso,
    sesion: async (correo) => {
      if (env("ROWS_FIXTURE")) return { prueba: true as const };
      const r = await generarEnlace({ supabaseUrl: env("SUPABASE_URL"), serviceKey: env("SUPABASE_SERVICE_KEY") }, correo, sitio + "juegos.html");
      if (!r.tokenHash) throw new Error("sin hashed_token");
      return { token_hash: r.tokenHash };
    },
  }, json);
}

// Entrada con contraseña (openspec: acceso-con-contrasena): preparar (sin sesión), cambiar y restablecer.
const esRutaContrasena = (ruta: string) => ruta.endsWith("/auth/preparar") || ruta.endsWith("/auth/contrasena") || ruta.endsWith("/auth/restablecer") || ruta.endsWith("/auth/olvide");
async function rutasContrasena(req: Request, url: URL, quien: Quien, admin: string): Promise<Response> {
  const deps = {
    supabaseUrl: env("SUPABASE_URL"), serviceKey: env("SUPABASE_SERVICE_KEY"), admin, prueba: !!env("ROWS_FIXTURE"),
    redirect: env("SITIO_URL") || "https://jalducin.github.io/platform-STALD/",
    esDeClase: async (correo: string) => {
      const [ingles, secundaria] = await Promise.all([filasIngles(), filasSecundaria()]);
      const j = await resolverJugador(correo, admin, ingles, secundaria, {});
      return !!j && j.tipo !== "invitado";
    },
  };
  if (url.pathname.endsWith("/auth/preparar")) return await handlePreparar(req, deps, json);
  if (url.pathname.endsWith("/auth/olvide")) return await handleOlvide(req, deps, json);
  if (url.pathname.endsWith("/auth/contrasena")) return await handleCambio(req, quien, deps, json);
  return await handleRestablecer(req, quien, deps, json);
}

// GET /salud → límite de GitHub y repo de datos, sin correo ni datos privados (openspec: vigilancia-servidor).
async function rutaSalud(): Promise<Response> {
  const salud = env("DATA_DIR")
    ? { ok: true, estado: "ok", github: null, revisado: new Date().toISOString() }
    : await revisarSalud({ token: env("GITHUB_TOKEN"), store: await getStore() });
  return json(salud, salud.ok ? 200 : 503);
}

// /ingles/alumnos[/quitar] → alta de alumnos y alumnas (solo admin, server/clases/alumnos.ts)
async function rutaAlumnos(req: Request, sub: string, email: string, admin: string): Promise<Response> {
  const conGrupos = await inglesEnPg();
  const inscribir = conGrupos ? async (nombre: string, grupo: string, desde: string) => {
    const r = await handleGrupos(new Request("http://x", { method: "POST", body: JSON.stringify({ alumno: nombre, grupo }) }), "/mover", { email: admin, admin, db: db!, hoy: () => desde }, json);
    return r.ok;
  } : undefined;
  return await handleAlumnos(req, sub, { email, admin, store: await getStore(), filas: () => Promise.resolve([]), inscribir, ahora: ahoraIso }, json);
}

// /ingles/grupos[/mover] → grupos de clase (solo admin, server/clases/grupos.ts; requiere la base migrada).
// /ingles/grupos/baja | /reactivar → baja de Inglés reversible (solo admin, server/clases/alumnos.ts; también sin la base).
// /ingles/grupos/secundaria → acceso a Secundaria sí/no (solo admin, openspec: secundaria-sin-notion).
// /ingles/grupos/ocultar → grupo oculto del panel del admin sí/no (solo admin, openspec: ingles-ocultar-grupos).
async function rutaGrupos(req: Request, sub: string, email: string, admin: string): Promise<Response> {
  if (sub === "/secundaria") return await handleSecundariaAlumno(req, { email, admin, store: await getStore(), hoy: () => mxToday(), slugPrevio: slugPrevioSecundaria }, json);
  if (sub === "/baja" || sub === "/reactivar") return await handleBajaIngles(req, sub, { email, admin, store: await getStore(), hoy: () => mxToday() }, json);
  if (!await inglesEnPg()) return json({ error: "sin_base" }, 503);
  // La inscripción de quien está de baja sigue vigente (para reactivarla en su grupo), pero no cuenta como miembro.
  const bajas = async () => new Set(Object.values(await leerRegistro(await getStore())).filter((a) => a.baja).map((a) => slugAlumno(a.nombre)));
  return await handleGrupos(req, sub, { email, admin, db: db!, hoy: () => mxToday(), bajas }, json);
}

// GET /ingles/resumen?grupo=<id>[&ocultos=1] → tablero del profe: indicadores y mapa de calor (solo admin, server/clases/resumen.ts,
// openspec: ingles-pro). La racha del alumno o alumna va dentro de /ingles/actividades (sin ruta aparte).
async function rutaResumen(req: Request, email: string, admin: string): Promise<Response> {
  const store = await getStore();
  const conGrupos = await inglesEnPg();
  return await handleResumen(req, {
    email, admin, store,
    alumnos: async () => {
      const registro = await leerRegistro(store);
      const nombres = [...new Set((await filasInglesActivas()).map((r) => r.alumno).filter((n): n is string => !!n))];
      return nombres.map((nombre) => ({ nombre, ...(inicioDe(registro, nombre) ? { inicio: inicioDe(registro, nombre) } : {}) }));
    },
    ...(conGrupos ? {
      grupoDe: (slug: string) => grupoDe(db!, slug, mxToday()), grupoInfo: (id: string) => grupoInfo(db!, id),
      ocultoAdmin: (id: string | null) => grupoOcultoAdmin(db!, id), // openspec: ingles-ocultar-grupos
    } : {}),
  }, json);
}

// Partes del panel del profe (openspec: panel-profe-peticiones): las mismas rutas sueltas, llamadas por dentro con el
// filtro de grupo y ocultos de la petición. Solo se arma para el admin (handlePanel y rutaData lo revisan antes).
function partesPanel(url: URL, email: string, admin: string): PartesPanel {
  const filtro = new URLSearchParams();
  for (const k of ["grupo", "ocultos", "hoy"]) { const v = url.searchParams.get(k); if (v) filtro.set(k, v); }
  const q = filtro.size ? "?" + filtro : "";
  return {
    grupos: () => rutaGrupos(new Request("http://x/ingles/grupos"), "", email, admin),
    alumnos: () => rutaAlumnos(new Request("http://x/ingles/alumnos"), "", email, admin),
    resumen: () => rutaResumen(new Request("http://x/ingles/resumen" + q), email, admin),
    entregas: async () => handleProfeEntregas(new Request("http://x/profe/entregas"), "", await depsMisiones(email, admin), json),
  };
}

// /ingles/actividades[/<id>] → actividades y exámenes del alumno o alumna (o del admin), con su grupo vigente.
async function rutaActividades(req: Request, sub: string, email: string, admin: string): Promise<Response> {
  if (!email) return json({ error: "missing_email" }, 400);
  if (await deBajaIngles(email, admin)) return json({ error: "baja_ingles" }, 403); // ni calendario ni Meet del grupo
  const all = await filasInglesActivas();
  const { rows, isAdmin } = filterForEmail(all, email, admin);
  const alumno = isAdmin ? null : (rows.find((r) => r.alumno)?.alumno ?? null);
  const store = await getStore();
  const inicio = inicioDe(await leerRegistro(store), alumno);
  // Grupo vigente (openspec: ingles-grupos): filtra el calendario y da horario y Meet a la página.
  const grupo = alumno && await inglesEnPg() ? await grupoDe(db!, slugAlumno(alumno), mxToday()) : null;
  const info = grupo ? await grupoInfo(db!, grupo) : null;
  const ranking = !isAdmin && !!alumno && await rankingVisible({ store, interruptores: leerInterruptores }, grupo); // openspec: rpg-fase2-ingles
  // Misiones (openspec: rpg-ingles-hero-card): la misma identidad que /misiones; si también está en Secundaria, /misiones
  // le da las de Secundaria, así que aquí no se avisa (las ve en su página de Secundaria).
  const persona = !isAdmin && !!alumno ? await personaMision(email, admin) : null;
  const misiones = persona?.tipo === "ingles" && await hayMisionesVisibles({ store, hoy: () => mxToday() }, persona);
  const quien = { isAdmin, alumno, ...(ranking ? { ranking } : {}), ...(misiones ? { misiones } : {}), ...(inicio ? { inicio } : {}), ...(grupo ? { grupo, grupoInfo: info && { id: info.id, nombre: info.nombre, nivel: info.nivel, horario: info.horario, meet_url: info.meet_url, color: info.color } } : {}) };
  return await handleActividades(req, sub, quien, store, json);
}

// GET /perfil → accesos del portal (sin filas ni correos ajenos).
async function rutaPerfil(email: string, admin: string): Promise<Response> {
  if (!email) return json({ error: "missing_email" }, 400);
  const store = await getStore();
  const [ingles, secundaria, inv] = await Promise.all([filasIngles(), filasSecundaria(), store.get<Invitados>("juegos/invitados.json")]);
  const perfil = armarPerfil(email, admin, ingles, secundaria, inv?.data ?? {});
  // De baja de Inglés: el portal ya no le muestra Inglés; nombre, Secundaria y Juegos no cambian.
  if (perfil.accesos.ingles && await deBajaIngles(email, admin)) perfil.accesos.ingles = false;
  return json(perfil);
}

// GET /ingles/data → filas de identidad del registro (Inglés ya no trae tareas de Notion); GET /data → base
// «📖 Clases» de Secundaria en Notion: historial sin consumidores en las páginas (openspec: secundaria-sin-notion).
// "/ingles/data" también termina en "/data": evaluarlo primero.
async function rutaData(url: URL, email: string, admin: string): Promise<Response> {
  const deIngles = url.pathname.endsWith("/ingles/data");
  if (!deIngles && !url.pathname.endsWith("/data")) return json({ error: "not_found" }, 404);
  if (!email) return json({ error: "missing_email" }, 400);
  // ?incluir=panel (openspec: panel-profe-peticiones): solo para el admin, el panel se arma en paralelo con las filas y
  // viaja en la misma respuesta; para cualquier otra persona el parámetro se ignora.
  const panelP = deIngles && url.searchParams.get("incluir") === "panel" && !!admin && email === admin ? armarPanel(partesPanel(url, email, admin)) : null;
  const all: (InglesRow | SecundariaRow)[] = deIngles ? await filasInglesActivas() : await loadRows(SECUNDARIA_DB_ID, extractSecundariaRow, "secundaria");
  const { rows, isAdmin } = filterForEmail(all, email, admin);
  // De baja de Inglés: sin filas y con la marca, para el aviso amable (sin la fecha; openspec: ingles-baja-alumno).
  const baja = deIngles && !isAdmin && !rows.length && await deBajaIngles(email, admin);
  const panel = panelP ? await panelP : null;
  return json({ rows, isAdmin, ...(baja ? { baja: true } : {}), ...(panel ? { panel } : {}), generatedAt: new Date().toISOString() });
}

// /gamificacion/… y /profe/nicks|ranking → nick público, ranking por grupo de Inglés y su moderación
// (openspec: rpg-fase2-ingles; interruptor `ranking` en config/interruptores.json, apagado por defecto).
async function depsGamificacion(email: string, admin: string): Promise<DepsGamificacion> {
  const store = await getStore();
  const conGrupos = await inglesEnPg();
  return {
    email, admin, store,
    registro: () => leerRegistro(store),
    esSecundaria: async (correo) => (await filasSecundaria()).some((f) => f.userEmails.includes(correo)),
    ...(conGrupos ? { grupoDe: (slug: string) => grupoDe(db!, slug, mxToday()) } : {}),
    items: async (hoy) => (await visibleItems(store, hoy)).items,
    interruptores: leerInterruptores,
    pasosMision: (slug) => pasosEntregados(store, "ingles", slug), // 20 puntos por paso (openspec: rpg-ingles-hero-card)
    cambiarRankingGeneral: async (valor) => { await escribirInterruptor(depsInterruptores, "ranking", valor); leerInterruptores.olvidar(); },
    hoy: () => mxToday(), ahora: ahoraIso,
  };
}
// Misiones principales (openspec: rpg-fase2-misiones). Quién pide, sin correo: admin, alumna de Secundaria, alumno
// activo de Inglés (con su grupo), de baja de Inglés o sin acceso (invitado de Juegos o correo no asignado).
async function personaMision(email: string, admin: string): Promise<PersonaMision> {
  if (!email) return { tipo: "sin_acceso" };
  if (admin && email === admin) return { tipo: "admin" };
  const sec = identidadSecundaria(await filasSecundaria(), email);
  if (sec) return { tipo: "secundaria", slug: sec.slug, nombre: sec.nombre };
  const activo = filterForEmail(await filasInglesActivas(), email, admin).rows.find((r) => r.alumno)?.alumno;
  if (activo) {
    const slug = slugAlumno(activo);
    const grupo = await inglesEnPg() ? await grupoDe(db!, slug, mxToday()) : null;
    return { tipo: "ingles", slug, nombre: activo.split(/\s+/)[0], grupo };
  }
  const registrado = filterForEmail(await filasIngles(), email, admin).rows.find((r) => r.alumno)?.alumno;
  if (registrado && await deBajaIngles(email, admin)) return { tipo: "baja", slug: slugAlumno(registrado) };
  return { tipo: "sin_acceso" };
}
async function depsMisiones(email: string, admin: string): Promise<DepsMisiones> {
  return {
    store: await getStore(), hoy: () => mxToday(), ahora: ahoraIso,
    persona: () => personaMision(email, admin),
    alumnasSecundaria: async () => alumnasSecundaria(await filasSecundaria()),
    nombreDe: async (slug, ambito) => {
      if (ambito === "secundaria") return (alumnasSecundaria(await filasSecundaria()).find((a) => a.slug === slug)?.nombre ?? null)?.split(/\s+/)[0] ?? null;
      const nombre = Object.values(await leerRegistro(await getStore())).map((a) => a.nombre).find((n) => slugAlumno(n) === slug);
      return nombre ? nombre.split(/\s+/)[0] : null;
    },
    // Las entregas viven en Postgres (stald_docs); sin la base migrada no se guardan en el repo de contenido.
    puedeGuardar: async () => !!env("DATA_DIR") || await inglesEnPg(),
  };
}
// Revisión del profe (openspec: revision-profe): en Postgres (stald_docs); sin la base migrada no se guarda.
async function depsRevision(email: string, verificado: boolean, admin: string): Promise<DepsRevision> {
  return {
    email, verificado, admin, store: await getStore(), hoy: () => mxToday(), ahora: ahoraIso,
    alumnas: async () => alumnasSecundaria(await filasSecundaria()),
    puedeGuardar: async () => !!env("DATA_DIR") || await inglesEnPg(),
  };
}
const RUTA_MISIONES = /\/misiones(\/.*)?$/;
const RUTA_PROFE_ENTREGAS = /\/profe\/entregas(\/.*)?$/;

// Rutas con identidad ya resuelta (o sin identidad: registro, salud y contraseña), en orden de evaluación.
async function rutear(req: Request, url: URL, quien: Quien, email: string, admin: string): Promise<Response> {
  if (url.pathname.endsWith("/juegos/registro")) return await registroJuegos(req, admin);
  if (esRutaContrasena(url.pathname)) return await rutasContrasena(req, url, quien, admin);

  // POST /auth/enlace → enlace de acceso para mandar por WhatsApp (solo admin con sesión).
  if (url.pathname.endsWith("/auth/enlace")) {
    return await handleEnlace(req, quien, { admin, supabaseUrl: env("SUPABASE_URL"), serviceKey: env("SUPABASE_SERVICE_KEY"), redirect: env("SITIO_URL") || "https://jalducin.github.io/platform-STALD/" }, json);
  }

  if (url.pathname.endsWith("/salud")) return await rutaSalud();

  const iAl = url.pathname.indexOf("/ingles/alumnos");
  if (iAl !== -1) return await rutaAlumnos(req, url.pathname.slice(iAl + "/ingles/alumnos".length), email, admin);

  const iGr = url.pathname.indexOf("/ingles/grupos");
  if (iGr !== -1) return await rutaGrupos(req, url.pathname.slice(iGr + "/ingles/grupos".length), email, admin);

  if (url.pathname.endsWith("/ingles/resumen")) return await rutaResumen(req, email, admin);
  // GET /ingles/panel → panel del profe en una petición (solo admin; openspec: panel-profe-peticiones)
  if (url.pathname.endsWith("/ingles/panel")) return await handlePanel(req, { email, admin, partes: partesPanel(url, email, admin) }, json);

  // /ingles/profe/actividades[/<id>] → ruta de estudio del profe (solo admin, server/clases/actividades.ts)
  const iProfe = url.pathname.indexOf("/ingles/profe/actividades");
  if (iProfe !== -1) {
    return await handleProfe(req, url.pathname.slice(iProfe + "/ingles/profe/actividades".length), email, admin, await getStore(), json);
  }

  // /secundaria/actividades[/<id>] → exámenes de Secundaria (openspec: examen-secundaria)
  const iSec = url.pathname.indexOf("/secundaria/actividades");
  if (iSec !== -1) {
    return await handleSecundaria(req, url.pathname.slice(iSec + "/secundaria/actividades".length), email, admin, await getStore(),
      filasSecundaria, json);
  }

  const idx = url.pathname.indexOf("/ingles/actividades");
  if (idx !== -1) return await rutaActividades(req, url.pathname.slice(idx + "/ingles/actividades".length), email, admin);

  const iGam = url.pathname.indexOf("/gamificacion/");
  if (iGam !== -1) return await handleGamificacion(req, url.pathname.slice(iGam + "/gamificacion".length), await depsGamificacion(email, admin), json);
  const iPg = url.pathname.search(/\/profe\/(nicks|ranking)(\/|$)/);
  if (iPg !== -1) return await handleProfeGamificacion(req, url.pathname.slice(iPg + "/profe".length), await depsGamificacion(email, admin), json);

  if (url.pathname.endsWith("/perfil")) return await rutaPerfil(email, admin);

  // /misiones, /profe/entregas y /practica/comprobar (openspec: rpg-fase2-misiones). Antes de /juegos/, que tiene
  // sus propias misiones (Dragon Run) bajo /juegos/….
  if (!url.pathname.includes("/juegos/")) {
    // GET/PUT /profe/revision → revisión de la semana de una alumna (solo admin; openspec: revision-profe).
    if (url.pathname.endsWith("/profe/revision")) return await handleRevision(req, await depsRevision(email, quien.ok && quien.verificado, admin), json);
    const mPe = url.pathname.match(RUTA_PROFE_ENTREGAS);
    if (mPe) return await handleProfeEntregas(req, mPe[1] || "", await depsMisiones(email, admin), json);
    const mMi = url.pathname.match(RUTA_MISIONES);
    if (mMi) return await handleMisiones(req, mMi[1] || "", await depsMisiones(email, admin), json);
    if (url.pathname.endsWith("/practica/comprobar")) return await handlePractica(req, await depsMisiones(email, admin), json);
  }

  // /juegos/… → partidas, ranking e invitados (server/juegos/juegos.ts)
  const iJuegos = url.pathname.indexOf("/juegos/");
  if (iJuegos !== -1) {
    return await handleJuegos(req, url.pathname.slice(iJuegos + "/juegos".length), email, {
      store: await getStore(), admin, filasIngles, filasSecundaria, realtime, cuentas,
    }, json);
  }

  return await rutaData(url, email, admin);
}

if (import.meta.main) Deno.serve({ port: Number(env("PORT")) || 8000 }, handler);
// Lee los interruptores al arrancar para que el primer /config ya los traiga (openspec: fix-e2e-rpg).
if (import.meta.main) leerInterruptores().catch(() => {}); // NOSONAR: sin esperar; el servidor ya atiende

// Retención de entregas (openspec: rpg-fase2-misiones): cada 31 de agosto se borra el texto de las entregas y queda la
// evaluación. Solo en Deno Deploy (Deno.cron) y con Postgres; en local y en pruebas no se programa.
if (import.meta.main && db && !env("DATA_DIR") && !env("ROWS_FIXTURE") && typeof Deno.cron === "function") {
  Deno.cron("retencion-entregas", CRON_RETENCION, async () => {
    const r = await aplicarRetencion(db, new Date().toISOString(), true);
    console.log(`retención de entregas: ${r.revisadas} revisadas, ${r.borradas} sin contenido, ${r.pendientes.length} pendientes`);
    const rb = await aplicarRetencionBorradores(db, true); // borradores de misiones (openspec: autoguardado-todo)
    console.log(`retención de borradores de misiones: ${rb.borrados} borrados`);
  });
}
