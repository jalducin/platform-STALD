// Rutas /ingles/actividades[/<id>[/resultados/<alumno>]] sobre el almacén JSON.
import { crearMemo } from "../cache.ts";
import {
  addIntento,
  ahoraIso,
  calcularRacha,
  type Correccion,
  type Ejercicio,
  esPara,
  abreYa,
  estadoItem,
  lunesSiguiente,
  fueraDeTiempoDe,
  grade,
  type Intento,
  type Item,
  maxIntentos,
  correccionDe,
  paraAlumno,
  mxToday,
  normalizeItem,
  publicQuestion,
  type Resultado,
  sanitizeRespuestas,
  selectQuestions,
  slugAlumno,
  temasAReforzar,
  temasRefuerzo,
  tieneReto,
} from "../motor.ts";
import { alumnasSecundaria, type FilaIdentidad, identidadSecundaria } from "./secundaria_registro.ts";
import { teoriaPublica } from "./practica.ts";
import type { Store } from "../store.ts";
import { leerCarpeta } from "../db.ts";

type Json = (body: unknown, status?: number) => Response;

export interface Identidad {
  isAdmin: boolean;
  alumno: string | null;
  slug?: string; // slug explícito (registro de Secundaria, openspec: secundaria-sin-notion); si falta, el de `alumno`
  inicio?: string; // lunes de inicio de un alta nueva (openspec: inicio-lunes-alumnos)
  grupo?: string; // grupo vigente (openspec: ingles-grupos); sin base de datos no se filtra
  grupoInfo?: { id: string; nombre: string; nivel: string | null; horario: string | null; meet_url: string | null; color: string } | null;
  misiones?: boolean; // tiene misiones principales visibles (openspec: rpg-ingles-hero-card)
  ranking?: boolean; // ranking de su grupo encendido (openspec: rpg-fase2-ingles): la página solo entonces pide el perfil
}

// Ámbito de contenido: el del grupo (contenido/) o la ruta de estudio del profe (contenido/profe/, openspec: ruta-profe).
export interface Ambito {
  contenido: string;
  clave: string;
}
export const AMBITO_CLASE: Ambito = { contenido: "contenido", clave: "clase" };
export const AMBITO_PROFE: Ambito = { contenido: "contenido/profe", clave: "profe" };
export const AMBITO_SECUNDARIA: Ambito = { contenido: "contenido/secundaria", clave: "secundaria" }; // openspec: examen-secundaria

// Contenido en caché 60 s con single-flight (openspec: cache-estabilidad): las cargas simultáneas de una clave
// vencida esperan una sola lectura del almacén.
const cache = crearMemo<unknown>({ ttlMs: 60_000 });

async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  return await cache.get(key, fn) as T;
}

export function clearCache() {
  cache.borrar();
}

async function loadRaw(store: Store, id: string, ambito: Ambito): Promise<Item | null> {
  return await cached(`${ambito.clave}:item:${id}`, async () => {
    const doc = (await store.get(`${ambito.contenido}/actividades/${id}.json`)) || (await store.get(`${ambito.contenido}/examenes/${id}.json`));
    return doc ? normalizeItem(doc.data) : null;
  });
}

// El refuerzo arma su banco con los bancos de otras actividades.
export async function loadItem(store: Store, id: string, ambito: Ambito = AMBITO_CLASE): Promise<Item | null> {
  const it = await loadRaw(store, id, ambito);
  if (!it || !it.bancoDe?.length) return it;
  const bancos = await Promise.all(it.bancoDe.map((b) => loadRaw(store, b, ambito)));
  const vistos = new Set<string>();
  const banco: Ejercicio[] = [];
  for (const b of bancos) for (const e of b?.banco || []) if (!vistos.has(e.id)) { vistos.add(e.id); banco.push(e); }
  return { ...it, banco: [...(it.banco || []), ...banco] };
}

interface Semana { id: string; titulo: string; grupos?: string[]; elementos: { id: string; tipo: string; fecha: string }[] }
// Grupos a los que aplica cada elemento (de su semana; openspec: ingles-grupos). Sin grupos = todos.
type ConGrupos = Item & { grupos?: string[] };

// Elementos visibles: los de semanas ya iniciadas + exámenes sueltos (p. ej. el diagnóstico).
// Suelto = ninguna semana lo referencia, aunque no haya iniciado (las semanas se suben por adelantado).
export async function visibleItems(store: Store, hoy: string, ambito: Ambito = AMBITO_CLASE): Promise<{ items: ConGrupos[]; semanaActual: Semana | null; semanaSiguiente: Semana | null }> {
  return await cached(`${ambito.clave}:visibles:${hoy}`, async () => {
    const nombres = (await store.list(`${ambito.contenido}/semanas`)).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5)).sort();
    const todas = (await Promise.all(nombres.map((id) => store.get<Semana>(`${ambito.contenido}/semanas/${id}.json`)))).map((d) => d!.data);
    // El domingo ya se ve la semana del lunes siguiente (openspec: semana-desde-domingo).
    const semanas = todas.filter((_s, i) => nombres[i] <= hoy || nombres[i] === lunesSiguiente(hoy));
    const enSemana = new Set(todas.flatMap((s) => s.elementos.map((e) => e.id)));
    const sueltos = (await store.list(`${ambito.contenido}/examenes`)).map((n) => n.replace(/\.json$/, "")).filter((id) => !enSemana.has(id));
    const ids = [...semanas.flatMap((s) => s.elementos.map((e) => e.id)), ...sueltos];
    // Ruta del profe a su ritmo (openspec: profe-ruta-abierta) y Secundaria, que adelanta clases del bloque de 2 semanas
    // (openspec: secundaria-adelantar): de sus semanas futuras entra lo que ya abrió (`disponibleDesde` ≤ hoy). El grupo
    // de Inglés sigue viendo solo semanas iniciadas.
    const adelanta = ambito.clave === AMBITO_PROFE.clave || ambito.clave === AMBITO_SECUNDARIA.clave;
    const adelantables = adelanta ? todas.filter((s) => !semanas.includes(s)).flatMap((s) => s.elementos.map((e) => e.id)) : [];
    // Estrictamente `disponibleDesde` ≤ hoy (sin el adelanto del domingo) y sin repetir ids ya listados.
    const yaListados = new Set(ids);
    const abiertas = (await Promise.all([...new Set(adelantables)].filter((id) => !yaListados.has(id)).map((id) => loadItem(store, id, ambito))))
      .filter((x): x is Item => !!x && x.disponibleDesde <= hoy);
    const gruposDe = new Map(todas.flatMap((s) => s.grupos?.length ? s.elementos.map((e) => [e.id, s.grupos!] as const) : []));
    const items: ConGrupos[] = [...(await Promise.all(ids.map((id) => loadItem(store, id, ambito)))).filter((x): x is Item => !!x), ...abiertas]
      .map((it) => gruposDe.has(it.id) ? { ...it, grupos: gruposDe.get(it.id) } : it);
    items.sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite));
    // «Esta semana» sigue siendo la que contiene hoy; el domingo, la siguiente va aparte para adelantar.
    const actuales = semanas.filter((s) => s.id <= hoy);
    return { items, semanaActual: actuales[actuales.length - 1] || null, semanaSiguiente: semanas.find((s) => s.id === lunesSiguiente(hoy)) || null };
  });
}

// Todos los elementos del ámbito, sin filtro de fecha: los de todas las semanas subidas (también futuras) y los
// exámenes sueltos, sin repetir. Para la revisión del profe, que navega semanas (openspec: revision-profe).
export async function todosLosElementos(store: Store, ambito: Ambito): Promise<Item[]> {
  return await cached(`${ambito.clave}:todos`, async () => {
    const nombres = (await store.list(`${ambito.contenido}/semanas`)).filter((n) => n.endsWith(".json"));
    // Una semana que falte o venga sin `elementos` se salta (no tumba la revisión).
    const semanas = (await Promise.all(nombres.map((n) => store.get<Semana>(`${ambito.contenido}/semanas/${n}`))))
      .map((d) => d?.data).filter((s): s is Semana => !!s && Array.isArray(s.elementos));
    const sueltos = (await store.list(`${ambito.contenido}/examenes`)).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5));
    const ids = [...new Set([...semanas.flatMap((s) => s.elementos.map((e) => e.id)), ...sueltos])];
    return (await Promise.all(ids.map((id) => loadItem(store, id, ambito)))).filter((x): x is Item => !!x);
  });
}

// Revisiones del profe de una alumna (openspec: revision-profe), solo lo que ella puede ver: calificación, comentario y
// fecha, y solo de las clases ya calificadas. Una consulta (revisiones/<slug>/). Si falla, ninguna (se registra).
async function revisionesVisibles(store: Store, slug: string): Promise<Map<string, { calificacion: number; comentario: string; revisadoEn: string }>> {
  try {
    const docs = await leerCarpeta<{ calificacion?: unknown; comentario?: unknown; revisadoEn?: unknown }>(store, `revisiones/${slug}`);
    return new Map(docs.filter((d) => d.nombre.endsWith(".json") && typeof d.data?.calificacion === "number")
      .map((d) => [d.nombre.slice(0, -5), { calificacion: d.data.calificacion as number, comentario: String(d.data.comentario ?? ""), revisadoEn: String(d.data.revisadoEn ?? "") }]));
  } catch (e) {
    console.error("revisiones:", e instanceof Error ? e.message : e);
    return new Map();
  }
}

// Elementos del grupo en la ruta del profe (openspec: profe-actividades-grupo): actividades, exámenes y refuerzos de
// todas las semanas subidas y los exámenes sueltos. El profe los resuelve antes: abren ya y vencen un día antes de
// que se abran al grupo.
const TIPOS_GRUPO = new Set(["actividad", "examen", "refuerzo"]);
function diaAnterior(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export function paraProfe(it: Item): Item {
  const { segundaOportunidad: _s, ...resto } = it; // el profe no espera la 2.ª oportunidad
  return { ...resto, disponibleDesde: "2000-01-01", fechaLimite: diaAnterior(it.disponibleDesde) };
}
async function itemsDelGrupo(store: Store): Promise<Item[]> {
  return await cached("clase:grupo-profe", async () => {
    const nombres = (await store.list("contenido/semanas")).filter((n) => n.endsWith(".json"));
    const semanas = (await Promise.all(nombres.map((n) => store.get<Semana>(`contenido/semanas/${n}`)))).map((d) => d!.data);
    const enSemana = new Set(semanas.flatMap((s) => s.elementos.map((e) => e.id)));
    const sueltos = (await store.list("contenido/examenes")).map((n) => n.replace(/\.json$/, "")).filter((id) => !enSemana.has(id));
    const ids = [...semanas.flatMap((s) => s.elementos.filter((e) => TIPOS_GRUPO.has(e.tipo)).map((e) => e.id)), ...sueltos];
    return (await Promise.all(ids.map((id) => loadItem(store, id)))).filter((x): x is Item => !!x && TIPOS_GRUPO.has(x.tipo));
  });
}

const rutaResultado = (id: string, slug: string) => `resultados/${id}/${slug}.json`;
// Borrador del intento abierto: { intento, respuestas, actualizado } (openspec: borrador-en-servidor).
const rutaBorrador = (id: string, slug: string) => `borradores/${id}/${slug}.json`;
// `paso` (opcional): índice de la pregunta visible al guardar, para volver al mismo paso (openspec: autoguardado-todo).
interface Borrador { intento: number; respuestas: Record<string, unknown>; actualizado: string; paso?: number }
const ARCHIVO_PROFE = "profe.json"; // intentos del profe en elementos del grupo: nunca cuentan como alumno

async function leerResultado(store: Store, id: string, slug: string) {
  return await store.get<Resultado>(rutaResultado(id, slug));
}

async function resultadosDe(store: Store, id: string): Promise<Resultado[]> {
  const nombres = (await store.list(`resultados/${id}`)).filter((n) => n.endsWith(".json") && !n.startsWith("_") && n !== ARCHIVO_PROFE);
  return (await Promise.all(nombres.map((n) => store.get<Resultado>(`resultados/${id}/${n}`)))).map((d) => d!.data);
}

function meta(it: ConGrupos) {
  return {
    id: it.id, tipo: it.tipo, titulo: it.titulo, nivel: it.nivel, descripcion: it.descripcion,
    disponibleDesde: it.disponibleDesde, fechaLimite: it.fechaLimite,
    intentosMax: tieneReto(it) ? maxIntentos(it) : 0,
    preguntas: tieneReto(it) ? (it.preguntasPorIntento || (it.banco || []).length) : 0,
    meetUrl: it.meetUrl ?? null, hora: it.hora ?? null, tieneReto: it.tipo === "meet" && tieneReto(it),
    // Material del profe en el Meet (guion o presentación), con o sin reto (openspec: meet-sin-reto).
    tieneMaterial: it.tipo === "meet" && !!(it.presentacion || (it.guion || []).length),
    ...(it.segundaOportunidad ? { segundaOportunidad: it.segundaOportunidad } : {}),
    ...(it.grupos ? { grupos: it.grupos } : {}),
    ...(it.alumnos ? { alumnos: it.alumnos } : {}),
    ...(it.materia ? { materia: it.materia } : {}), // Secundaria (openspec: secundaria-mis-clases)
    ...(it.dia ? { dia: it.dia } : {}), // día del horario, para adelantar clases (openspec: secundaria-adelantar)
    // Mundo explícito y títulos de los temas (árbol de habilidades; openspec: rpg-fase2-misiones). Sin respuestas.
    ...(it.mundo ? { mundo: it.mundo } : {}),
    ...(it.temas?.length ? { temas: it.temas.map((t) => t.titulo) } : {}),
  };
}

// Preguntas del intento n para un alumno (o para el admin en vista previa).
async function preguntasPara(store: Store, it: Item, alumno: string | null, n: number) {
  const slug = alumno ? slugAlumno(alumno) : "admin";
  let temas: string[] | undefined;
  if (it.tipo === "refuerzo" && alumno) {
    const base = it.basadoEn ? (await leerResultado(store, it.basadoEn, slug))?.data ?? null : null;
    const resp = it.respaldo ? (await leerResultado(store, it.respaldo, slug))?.data ?? null : null;
    temas = temasRefuerzo(it, base, resp);
  }
  return { preguntas: selectQuestions(it.banco || [], it, slug, n, temas), enfoque: temas || [] };
}

// ¿El mejor intento llegó a tiempo? (bonus de XP, openspec: gamificacion-nucleo). Sin intentos: null.
function mejorATiempo(r: Resultado | null): boolean | null {
  if (!r?.mejor) return null;
  const mejor = r.intentos.find((i) => i.n === r.mejor!.n);
  return mejor ? !mejor.fueraDeTiempo : null;
}

// Temas del último intento (título, porcentaje y estado), para el árbol de habilidades (openspec: rpg-fase2-misiones).
function temasDelUltimo(r: Resultado | null) {
  const ult = r?.intentos.at(-1);
  return ult ? (ult.calificacion.secciones || []).map((s) => ({ titulo: s.titulo, porcentaje: s.porcentaje, estado: s.estado })) : [];
}

// GET /ingles/actividades → elementos con estado (alumno) o con resultados y resumen (admin)
async function listarActividades(quien: Identidad, store: Store, json: Json, hoy: string, ambito: Ambito, slug: string | null): Promise<Response> {
  const { items, ...propias } = await visibleItems(store, hoy, ambito);
  const esProfe = ambito.clave === "profe";
  // Ruta del profe (openspec: profe-grupo-y-ruta-ia): `semana`/`semanaSiguiente` son siempre las del grupo (lo del grupo
  // ya está en su lista) y, si tiene ruta propia, sus semanas van aparte en `semanaPropia`/`semanaSiguientePropia`.
  const { semanaActual, semanaSiguiente } = esProfe ? await visibleItems(store, hoy, AMBITO_CLASE) : propias;
  const resumirSemana = (s: Semana) => ({ id: s.id, titulo: s.titulo, ids: s.elementos.map((e) => e.id) });
  const semana = semanaActual ? resumirSemana(semanaActual) : null;
  const siguiente = {
    ...(semanaSiguiente ? { semanaSiguiente: resumirSemana(semanaSiguiente) } : {}),
    ...(esProfe && propias.semanaActual ? { semanaPropia: resumirSemana(propias.semanaActual) } : {}),
    ...(esProfe && propias.semanaSiguiente ? { semanaSiguientePropia: resumirSemana(propias.semanaSiguiente) } : {}),
  };
  if (quien.isAdmin) {
    const conRes = await Promise.all(items.map(async (it) => ({ ...meta(it), ...(it.prorrogas ? { prorrogas: it.prorrogas } : {}), resultados: tieneReto(it) ? await resultadosDe(store, it.id) : [] })));
    const porAlumno = new Map<string, Resultado[]>();
    for (const it of conRes) for (const r of it.resultados) { if (!porAlumno.has(r.alumno)) { porAlumno.set(r.alumno, []); } porAlumno.get(r.alumno)!.push(r); }
    const resumen = Object.fromEntries([...porAlumno].map(([a, rs]) => [a, { temasAReforzar: temasAReforzar(rs) }]));
    return json({ isAdmin: true, hoy, semana, ...siguiente, items: conRes, resumen });
  }
  const grupo = esProfe ? (await itemsDelGrupo(store)).map(paraProfe) : [];
  const deGrupo = new Set(grupo.map((g) => g.id));
  const todos = [...items, ...grupo].sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite));
  // Alumnos y alumnas nuevos: lo que venció antes de su lunes de inicio no aparece (openspec: inicio-lunes-alumnos).
  const suyos = todos.filter((it: ConGrupos) => !quien.grupo || !it.grupos || it.grupos.includes(quien.grupo)) // calendario por grupo
    .filter((it) => esPara(it, slug!)) // exclusivos (openspec: examen-secundaria)
    .map((base) => paraAlumno(base, slug!)).filter((it) => !quien.inicio || it.fechaLimite >= quien.inicio);
  const diasConEntrega = new Set<string>(); // racha (openspec: ingles-pro)
  // Secundaria: calificación y comentario del profe en sus clases revisadas (openspec: revision-profe).
  const revisiones = ambito.clave === AMBITO_SECUNDARIA.clave ? await revisionesVisibles(store, slug!) : new Map();
  const conEstado = await Promise.all(suyos.map(async (it) => {
    const r = tieneReto(it) ? (await leerResultado(store, it.id, slug!))?.data ?? null : null;
    for (const i of r?.intentos || []) diasConEntrega.add(mxToday(new Date(i.enviadoEn)));
    return { ...meta(it), estado: estadoItem(it, hoy, r), intentosUsados: r?.intentos.length || 0, mejor: r?.mejor ?? null, mejorATiempo: mejorATiempo(r), ultimoEnvio: r?.intentos.at(-1)?.enviadoEn ?? null, ultimoTemas: temasDelUltimo(r), ...(deGrupo.has(it.id) ? { grupo: true } : {}), ...(revisiones.has(it.id) ? { revision: revisiones.get(it.id) } : {}) };
  }));
  const plan = esProfe ? (await store.get(`${ambito.contenido}/plan.json`))?.data ?? null : undefined;
  return json({ isAdmin: false, hoy, semana, ...siguiente, items: conEstado, racha: calcularRacha(diasConEntrega, hoy), ...(plan !== undefined ? { plan } : {}), ...(quien.inicio ? { inicio: quien.inicio } : {}), ...(quien.grupoInfo ? { grupo: quien.grupoInfo } : {}), ...(quien.ranking ? { ranking: true } : {}), ...(quien.misiones ? { misiones: true } : {}) });
}

// Elemento pedido; en la ruta del profe, si no es suyo, el del grupo con sus fechas de profe.
async function cargarElemento(store: Store, id: string, ambito: Ambito): Promise<Item | null> {
  let base = await loadItem(store, id, ambito);
  if (!base && ambito.clave === "profe") {
    const g = await loadItem(store, id);
    if (g && TIPOS_GRUPO.has(g.tipo)) base = paraProfe(g);
  }
  return base;
}

// Elemento sin reto. Meet sin reto (openspec: meet-sin-reto): el profe abre su material (guion, presentación, teoría);
// alumnos y alumnas, desde su fecha, el material de lectura (teoría y tips), que es su actividad. No hay nada que resolver.
function materialSinReto(req: Request, partes: string[], it: Item, quien: Identidad, hoy: string, json: Json): Response {
  if (req.method === "GET" && partes.length === 1 && it.tipo === "meet") {
    if (!quien.isAdmin && !abreYa(it.disponibleDesde, hoy)) return json({ error: "no_disponible", disponibleDesde: it.disponibleDesde }, 403);
    return json({
      ...meta(it), material: true, teoria: teoriaPublica(it.teoria), tips: it.tips || [],
      ...(quien.isAdmin && it.guion ? { guion: it.guion } : {}), ...(quien.isAdmin && it.presentacion ? { presentacion: it.presentacion } : {}),
      temas: [], enfoque: [], intento: 0, intentosUsados: 0, vistaPrevia: quien.isAdmin, preguntas: [],
    });
  }
  return json({ error: "no_aplica" }, 400);
}

// Petición a /ingles/actividades/<id>[/...] ya resuelta al elemento con reto que ve quien pide.
interface CtxElemento {
  req: Request;
  quien: Identidad;
  store: Store;
  json: Json;
  ambito: Ambito;
  hoy: string;
  slug: string | null;
  base: Item; // el elemento tal como está guardado (sin ajustes por alumno)
  it: Item; // el elemento para quien pide (con su prórroga si es alumno o alumna)
}

// DELETE /ingles/actividades/<id>/resultados/<alumno> → reiniciar (solo admin)
async function reiniciarResultado(c: CtxElemento, alumno: string): Promise<Response> {
  const { quien, store, json, it } = c;
  if (!quien.isAdmin) return json({ error: "solo_admin" }, 403);
  await store.remove(rutaResultado(it.id, slugAlumno(alumno)), `Reinicio de ${it.id} para ${alumno}`);
  return json({ borrado: true });
}

// POST /ingles/actividades/<id>/prorroga { alumno, fecha|null } → prórroga por alumno o alumna (solo admin,
// openspec: ingles-pro). Se guarda en el JSON del elemento (`prorrogas`), igual que si se editara a mano.
async function prorrogar(c: CtxElemento): Promise<Response> {
  const { req, quien, store, json, ambito, base } = c;
  if (!quien.isAdmin || ambito.clave !== "clase") return json({ error: "solo_admin" }, 403);
  let body: { alumno?: unknown; fecha?: unknown } = {};
  try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
  const alumnoSlug = String(body.alumno ?? "").trim() ? slugAlumno(String(body.alumno)) : "";
  if (!alumnoSlug || alumnoSlug === "sin-nombre") return json({ error: "alumno_invalido" }, 400);
  const fecha = body.fecha === null || body.fecha === undefined || body.fecha === "" ? null : String(body.fecha);
  if (fecha !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(Date.parse(fecha)) || fecha < base.disponibleDesde)) return json({ error: "fecha_invalida" }, 400);
  for (let i = 0; i < 3; i++) {
    const ruta = (await store.get(`${ambito.contenido}/actividades/${base.id}.json`)) ? `${ambito.contenido}/actividades/${base.id}.json` : `${ambito.contenido}/examenes/${base.id}.json`;
    const doc = await store.get<Record<string, unknown>>(ruta);
    if (!doc) return json({ error: "no_encontrado" }, 404);
    const prorrogas = { ...((doc.data.prorrogas as Record<string, string>) || {}) };
    if (fecha) prorrogas[alumnoSlug] = fecha;
    else delete prorrogas[alumnoSlug];
    const data: Record<string, unknown> = { ...doc.data, prorrogas };
    if (!Object.keys(prorrogas).length) delete data.prorrogas;
    if (await store.put(ruta, data, doc.sha, `${base.id}: prórroga de ${alumnoSlug} → ${fecha ?? "sin prórroga"}`)) {
      clearCache();
      return json({ ok: true, id: base.id, alumno: alumnoSlug, fecha, prorrogas });
    }
  }
  return json({ error: "conflicto_escritura" }, 503);
}

type DocResultado = Awaited<ReturnType<typeof leerResultado>>;

// Alumno o alumna que aún no puede resolver el elemento: la respuesta de error, o null si puede.
function bloqueoDeAlumno(c: CtxElemento, doc: DocResultado | null): Response | null {
  const { json, hoy, it } = c;
  const estado = estadoItem(it, hoy, doc?.data ?? null);
  if (estado === "proximamente") return json({ error: "no_disponible", disponibleDesde: it.disponibleDesde }, 403);
  if (estado === "completo") return json({ error: "sin_intentos", resultado: doc!.data }, 409);
  if (estado === "en-espera") return json({ error: "segunda_pronto", desde: it.segundaOportunidad }, 403);
  return null;
}

// Preguntas del intento n: corrección del intento anterior (si aplica) o selección nueva, y temas de enfoque.
interface PreguntasIntento { correccion: Correccion | null; preguntas: Ejercicio[]; enfoque: string[] }

// Corrección: a partir del intento anterior (del alumno o alumna, o del que ve el admin en vista previa).
async function preguntasDelIntento(c: CtxElemento, doc: DocResultado | null, alumnoVista: string | null, n: number): Promise<PreguntasIntento> {
  const { quien, store, it } = c;
  let docVista = doc;
  if (quien.isAdmin) docVista = alumnoVista ? await leerResultado(store, it.id, slugAlumno(alumnoVista)) : null;
  const correccion = n > 1 ? correccionDe(it, docVista?.data.intentos[n - 2]) : null;
  const seleccion = await preguntasPara(store, it, alumnoVista, n);
  const preguntas = correccion ? correccion.preguntas : seleccion.preguntas;
  return { correccion, preguntas, enfoque: seleccion.enfoque };
}

// PUT /<id>/borrador { intento, respuestas } → avance del intento abierto en el servidor; vacío lo borra.
async function guardarBorrador(c: CtxElemento, n: number, p: PreguntasIntento): Promise<Response> {
  const { req, quien, store, json, slug, it } = c;
  const { correccion, preguntas } = p;
  if (req.method !== "PUT") return json({ error: "metodo_no_permitido" }, 405);
  if (quien.isAdmin) return json({ error: "solo_alumno" }, 403);
  let body: { intento?: number; respuestas?: unknown; paso?: unknown } = {};
  try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
  if (body.intento !== n) return json({ error: "intento_invalido", esperado: n }, 409);
  const paso = Number.isInteger(body.paso) && (body.paso as number) >= 0 && (body.paso as number) < preguntas.length ? body.paso as number : undefined;
  const fijas = new Set(Object.keys(correccion?.fijas || {}));
  const respuestas = Object.fromEntries(Object.entries(sanitizeRespuestas(preguntas, body.respuestas)).filter(([id]) => !fijas.has(id)));
  const ruta = rutaBorrador(it.id, slug!);
  if (!Object.keys(respuestas).length) {
    if (await store.get(ruta)) await store.remove(ruta, `${it.id}: borrador vacío de ${quien.alumno}`);
    return json({ guardado: true, vacio: true });
  }
  const borrador: Borrador = { intento: n, respuestas, actualizado: ahoraIso(), ...(paso !== undefined ? { paso } : {}) };
  for (let i = 0; i < 3; i++) {
    const actual = await store.get<Borrador>(ruta);
    if (await store.put(ruta, borrador, actual?.sha ?? null, `${it.id}: borrador de ${quien.alumno}`)) return json({ guardado: true, actualizado: borrador.actualizado });
  }
  return json({ error: "conflicto_escritura" }, 503);
}

// GET /ingles/actividades/<id> → el elemento con las preguntas del intento que toca (sin respuestas).
async function verElemento(c: CtxElemento, n: number, usados: number, alumnoVista: string | null, p: PreguntasIntento): Promise<Response> {
  const { quien, store, json, slug, it } = c;
  const { correccion, preguntas, enfoque } = p;
  const titulos = new Map((it.temas || []).map((t) => [t.id, t.titulo]));
  const bor = !quien.isAdmin && slug ? (await store.get<Borrador>(rutaBorrador(it.id, slug)))?.data : null;
  return json({
    ...meta(it), teoria: teoriaPublica(it.teoria), tips: it.tips || [],
    ...(quien.isAdmin && it.guion ? { guion: it.guion } : {}),
    ...(quien.isAdmin && it.presentacion ? { presentacion: it.presentacion } : {}),
    temas: (it.temas || []).map((t) => ({ id: t.id, titulo: t.titulo })),
    enfoque: enfoque.map((t) => titulos.get(t) || t),
    intento: n, intentosUsados: usados, vistaPrevia: quien.isAdmin,
    ...(correccion ? { correccion: { fijas: correccion.fijas, anteriores: correccion.anteriores } } : {}),
    // Fichas y pares barajados con la misma base que la selección: elemento + alumno (o admin) + intento.
    preguntas: preguntas.map((p) => publicQuestion(p, `${it.id}|${alumnoVista ? slugAlumno(alumnoVista) : "admin"}|${n}`)),
    ...(bor && bor.intento === n ? { borrador: { respuestas: bor.respuestas, actualizado: bor.actualizado, ...(bor.paso !== undefined ? { paso: bor.paso } : {}) } } : {}),
  });
}

// POST /ingles/actividades/<id> { intento, respuestas } → califica; el alumno o alumna lo guarda, el admin no.
async function enviarIntento(c: CtxElemento, n: number, p: PreguntasIntento): Promise<Response> {
  const { req, quien, store, json, hoy, slug, it } = c;
  const { correccion, preguntas } = p;
  let body: { intento?: number; respuestas?: unknown } = {};
  try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
  if (!quien.isAdmin && body.intento !== n) return json({ error: "intento_invalido", esperado: n }, 409);
  // Las correctas del intento anterior mandan sobre lo que envíe el cliente.
  const respuestas = { ...sanitizeRespuestas(preguntas, body.respuestas), ...(correccion?.fijas || {}) };
  const calificacion = grade(it, preguntas, respuestas);
  if (quien.isAdmin) return json({ guardado: false, intento: n, intentosMax: maxIntentos(it), calificacion });

  const intento: Intento = { n, enviadoEn: ahoraIso(), fueraDeTiempo: fueraDeTiempoDe(it, n, hoy), preguntas: preguntas.map((p) => p.id), respuestas, calificacion };
  for (let i = 0; i < 3; i++) {
    const actual = await leerResultado(store, it.id, slug!);
    if ((actual?.data.intentos.length || 0) !== n - 1) return json({ error: "intento_invalido", esperado: (actual?.data.intentos.length || 0) + 1 }, 409);
    const nuevo = addIntento(actual?.data ?? null, it, quien.alumno!, intento);
    const ok = await store.put(rutaResultado(it.id, slug!), nuevo, actual?.sha ?? null, `${it.id}: intento ${n} de ${quien.alumno}`);
    const restantes = estadoItem(it, hoy, nuevo) === "completo" ? 0 : maxIntentos(it) - n;
    if (ok) {
      // Enviado: el borrador sobra. Si no se puede borrar, la calificación ya quedó guardada.
      try { if (await store.get(rutaBorrador(it.id, slug!))) await store.remove(rutaBorrador(it.id, slug!), `${it.id}: borrador enviado de ${quien.alumno}`); }
      catch (e) { console.error("borrador:", e instanceof Error ? e.message : e); }
      // aTiempo / mejorATiempo: bonus de XP (openspec: gamificacion-nucleo).
      return json({ guardado: true, intento: n, intentosMax: maxIntentos(it), restantes, calificacion, mejor: nuevo.mejor, aTiempo: !intento.fueraDeTiempo, mejorATiempo: mejorATiempo(nuevo) });
    }
  }
  return json({ error: "conflicto_escritura" }, 503);
}

export async function handleActividades(req: Request, subpath: string, quien: Identidad, store: Store, json: Json, ambito: Ambito = AMBITO_CLASE): Promise<Response> {
  if (!quien.isAdmin && !quien.alumno) return json({ error: "sin_acceso" }, 403);
  const url = new URL(req.url);
  const hoy = url.searchParams.get("hoy") && Deno.env.get("PERMITIR_HOY") === "1" ? url.searchParams.get("hoy")! : mxToday();
  const partes = subpath.split("/").filter(Boolean).map(decodeURIComponent);
  const slug = quien.alumno ? (quien.slug ?? slugAlumno(quien.alumno)) : null;

  // GET /ingles/actividades → elementos con estado (alumno) o con resultados y resumen (admin)
  if (partes.length === 0 && req.method === "GET") return await listarActividades(quien, store, json, hoy, ambito, slug);

  const base = await cargarElemento(store, partes[0], ambito);
  if (!base || (slug && !quien.isAdmin && !esPara(base, slug))) return json({ error: "no_encontrado" }, 404);
  const it = slug && !quien.isAdmin ? paraAlumno(base, slug) : base;
  if (!tieneReto(it)) return materialSinReto(req, partes, it, quien, hoy, json);
  const c: CtxElemento = { req, quien, store, json, ambito, hoy, slug, base, it };

  if (req.method === "DELETE" && partes[1] === "resultados" && partes[2]) return await reiniciarResultado(c, partes[2]);
  if (req.method === "POST" && partes[1] === "prorroga" && partes.length === 2) return await prorrogar(c);
  const esBorrador = partes.length === 2 && partes[1] === "borrador";
  if (partes.length !== 1 && !esBorrador) return json({ error: "not_found" }, 404);

  // Intento que toca: alumno = usados + 1; admin = ?intento (vista previa) como ?alumno o como "admin".
  const alumnoVista = quien.isAdmin ? url.searchParams.get("alumno") : quien.alumno;
  const doc = slug ? await leerResultado(store, it.id, slug) : null;
  const usados = doc?.data.intentos.length || 0;
  const n = quien.isAdmin ? Math.max(1, Number(url.searchParams.get("intento")) || 1) : usados + 1;
  if (!quien.isAdmin) {
    const bloqueo = bloqueoDeAlumno(c, doc);
    if (bloqueo) return bloqueo;
  }
  const p = await preguntasDelIntento(c, doc, alumnoVista, n);

  if (esBorrador) return await guardarBorrador(c, n, p);
  if (req.method === "GET") return await verElemento(c, n, usados, alumnoVista, p);
  if (req.method === "POST") return await enviarIntento(c, n, p);

  return json({ error: "metodo_no_permitido" }, 405);
}

// /ingles/profe/actividades[/<id>] → ruta de estudio del profe: solo el admin, atendido como el alumno "Profe".
export const ALUMNO_PROFE = "Profe";
export async function handleProfe(req: Request, subpath: string, email: string, admin: string, store: Store, json: Json): Promise<Response> {
  if (!admin || (email || "").trim().toLowerCase() !== admin) return json({ error: "solo_admin" }, 403);
  return await handleActividades(req, subpath, { isAdmin: false, alumno: ALUMNO_PROFE }, store, json, AMBITO_PROFE);
}

// /secundaria/actividades[/<id>] → clases y exámenes de Secundaria (openspec: examen-secundaria, secundaria-sin-notion).
// Identidad: filas del registro contenido/secundaria/alumnos.json (o, mientras falte, de Notion; ver
// server/clases/secundaria_registro.ts). El admin ve resultados y la lista de alumnas; con `?alumna=<slug>` (solo GET de la
// lista) ve las clases de esa alumna como ella las ve, de solo lectura. Quien está en el registro entra con su nombre
// y su slug; nadie más.
export async function handleSecundaria(req: Request, subpath: string, email: string, admin: string, store: Store,
  filas: () => Promise<FilaIdentidad[]>, json: Json): Promise<Response> {
  const correo = (email || "").trim().toLowerCase();
  if (!correo) return json({ error: "missing_email" }, 400);
  if (admin && correo === admin) {
    const esLista = req.method === "GET" && !subpath.split("/").some(Boolean);
    if (!esLista) return await handleActividades(req, subpath, { isAdmin: true, alumno: null }, store, json, AMBITO_SECUNDARIA);
    const alumnas = alumnasSecundaria(await filas());
    const pedida = new URL(req.url).searchParams.get("alumna");
    const conExtra = (extra: Record<string, unknown>): Json => (b, s) => json(!s || s === 200 ? { ...(b as Record<string, unknown>), ...extra } : b, s);
    if (!pedida) return await handleActividades(req, subpath, { isAdmin: true, alumno: null }, store, conExtra({ alumnas }), AMBITO_SECUNDARIA);
    const vistaDe = alumnas.find((a) => a.slug === pedida);
    if (!vistaDe) return json({ error: "alumna_no_encontrada" }, 404);
    // Lo mismo que ve ella (exclusivos, prórrogas, estado, intentos y mejor), marcado como vista del admin.
    return await handleActividades(req, subpath, { isAdmin: false, alumno: vistaDe.nombre, slug: vistaDe.slug }, store,
      conExtra({ isAdmin: true, vistaDe, alumnas }), AMBITO_SECUNDARIA);
  }
  const quien = identidadSecundaria(await filas(), correo);
  if (!quien) return json({ error: "sin_acceso" }, 403);
  return await handleActividades(req, subpath, { isAdmin: false, alumno: quien.nombre, slug: quien.slug }, store, json, AMBITO_SECUNDARIA);
}
