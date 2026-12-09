// Plataforma de juegos: identidad del jugador, partidas con tope, ranking semanal e invitados.
// Datos en el repo privado: juegos/semanas/<lunes>/<id>.json (sin correos) y juegos/invitados.json (correos
// de invitados, solo para análisis del admin). Ver openspec: juegos-plataforma.
import { mxToday, slugAlumno } from "../motor.ts";
import { decodeBase64 } from "jsr:@std/encoding@1/base64";
import type { Doc, Store } from "../store.ts";
import { handleSalas, resumenSalas } from "./salas.ts";
import { handleProgreso } from "./progreso.ts";
import type { ConfigRealtime } from "./realtime.ts";
import { armarJugadores, type Cuenta } from "./jugadores.ts";
import { crearMemo } from "../cache.ts";
import { leerCarpeta } from "../db.ts";
import { CATALOGO_CLASICOS_RAPIDOS } from "./clasicos_rapidos.ts"; // clasicos-rapidos
import { invalidarRanking } from "../cache_ranking.ts"; // rpg-fase2-ingles: el ranking de Inglés usa el nick de Juegos
import { topeRankingCopa } from "./karts_copa.ts"; // karts-copa-en-sala
import { CARRERAS, rankingCarreraSala } from "./carreras.ts"; // karts-salida-y-puntos
import { puntosArenaSala } from "./arena.ts"; // futbolito-arena
import { puntosBrigadaSala } from "./brigada.ts"; // brigada
// futbolito-arena y brigada: en sus salas los puntos de ranking salen del resultado validado por el servidor.
const PUNTOS_DEL_RESULTADO: Record<string, (store: Store, sala: string, id: string) => Promise<number | "pendiente" | null>> = {
  "futbolito-arena": puntosArenaSala, brigada: puntosBrigadaSala,
};

type Json = (body: unknown, status?: number) => Response;

interface FilaConUsuarios {
  userEmails: string[];
  userNames: string[];
  alumno?: string | null;
}

export interface Avatar {
  emoji: string;
  color: string;
  foto?: string; // token de juegos/fotos/<token>.json (openspec: avatar-foto)
}

export interface Jugador {
  id: string;
  nombre: string; // el nick si tiene uno (openspec: nick-jugadores)
  nombreReal?: string; // nombre de las clases o apodo de registro, solo cuando hay nick
  tipo: "alumno" | "invitado" | "admin";
  avatar?: Avatar;
}

// Avatares permitidos: personajes (sin fotos) y colores de fondo. Única fuente válida.
export const AVATARES = [
  "🦊", "🐼", "🐯", "🦁", "🐸", "🐵", "🦄", "🐙", "🦖", "🐧", "🐨", "🐰", "🦉", "🐢", "🐬", "🦋",
  "🐝", "🐱", "🐶", "🦜", "🌮", "🌶️", "🌵", "🪅", "⚽", "🏀", "🎸", "🎨", "🚀", "🌈", "⭐", "👾",
];
export const COLORES = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#6366f1", "#a855f7", "#ec4899", "#64748b"];

function fnv(s: string): number {
  let h = 2166136261;
  for (const ch of s) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export const avatarPorDefecto = (id: string): Avatar => ({ emoji: AVATARES[fnv(id) % AVATARES.length], color: COLORES[fnv(id + "|c") % COLORES.length] });
const rutaPerfil = (id: string) => `juegos/perfiles/${id}.json`;
// Nicks de jugadores: { "<id>": "<nick>" }, sin correos (openspec: nick-jugadores).
export const RUTA_NICKS = "juegos/nicks.json";
export type Nicks = Record<string, string>;

// Fotos de avatar: JPEG 128×128 hecho en el navegador; el token aleatorio es el único enlace.
const rutaFoto = (token: string) => `juegos/fotos/${token}.json`;
const RUTA_INDICE_FOTOS = "juegos/fotos/indice.json";
const MAX_FOTO = 40_000;
const PREFIJO_JPEG = "data:image/jpeg;base64,";
interface Foto {
  id: string;
  nombre: string;
  imagen: string;
  en: string;
}
type IndiceFotos = Record<string, { nombre: string; token: string; en: string }>;
// En memoria 60 s como máximo: otro isolate de Deno Deploy pudo borrar la foto.
const cacheFotos = new Map<string, { t: number; b: Uint8Array<ArrayBuffer> | null }>();
const TTL_FOTO_MS = 60_000;

function bytesJpeg(imagen: unknown): Uint8Array<ArrayBuffer> | null {
  if (typeof imagen !== "string" || imagen.length > MAX_FOTO || !imagen.startsWith(PREFIJO_JPEG)) return null;
  try {
    const b = new Uint8Array(decodeBase64(imagen.slice(PREFIJO_JPEG.length)));
    return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? b : null;
  } catch {
    return null;
  }
}

function nuevoToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Guarda el avatar en el perfil, la semana actual, el índice de fotos y la caché; borra la foto anterior si cambió.
async function guardarAvatar(store: Store, jugador: Jugador, avatar: Avatar, lunes: string, ahora: string, quien: string) {
  const previo = (await store.get<Avatar>(rutaPerfil(jugador.id)))?.data?.foto ?? jugador.avatar?.foto;
  for (let i = 0; i < 3; i++) {
    const doc = await store.get<Avatar>(rutaPerfil(jugador.id));
    if (await store.put(rutaPerfil(jugador.id), avatar, doc?.sha ?? null, `juegos: avatar de ${quien}`)) break;
  }
  jugador.avatar = avatar;
  for (const [k, m] of cacheJugadores) if (m.j.id === jugador.id) cacheJugadores.set(k, { ...m, j: { ...m.j, avatar } });
  // Que el ranking lo muestre ya: actualizar la semana si existe.
  const ruta = `juegos/semanas/${lunes}/${jugador.id}.json`;
  for (let i = 0; i < 3; i++) {
    const doc = await store.get<Semana>(ruta);
    if (!doc || await store.put(ruta, { ...doc.data, avatar }, doc.sha, `juegos: avatar de ${quien}`)) break;
  }
  cache.borrar(lunes);
  if (previo === avatar.foto) return;
  if (previo) {
    await store.remove(rutaFoto(previo), `juegos: se quita foto de ${quien}`);
    cacheFotos.delete(previo);
  }
  for (let i = 0; i < 3; i++) {
    const doc = await store.get<IndiceFotos>(RUTA_INDICE_FOTOS);
    const idx: IndiceFotos = { ...(doc?.data ?? {}) };
    if (avatar.foto) idx[jugador.id] = { nombre: jugador.nombre, token: avatar.foto, en: ahora };
    else delete idx[jugador.id];
    if (await store.put(RUTA_INDICE_FOTOS, idx, doc?.sha ?? null, "juegos: índice de fotos")) break;
  }
}

export interface Invitado {
  nombre: string;
  registradoEn: string;
  ultimaVisita: string;
  visitas: number;
}
export type Invitados = Record<string, Invitado>;

interface Partida {
  juego: string;
  puntos: number;
  aciertos: number;
  total: number;
  segundos: number;
  en: string;
  modo?: "sala"; // partida multijugador (openspec: puntos-por-tipo); sin modo = individual
  sala?: string; // código de la sala
}

interface Semana {
  id: string;
  nombre: string;
  tipo: Jugador["tipo"];
  partidas: Partida[];
  mejores: Record<string, number>;
  total: number; // totalIndividual + totalPartidas
  totalIndividual?: number;
  totalPartidas?: number;
  actualizado?: string;
  avatar?: Avatar;
}

// Catálogo del servidor: solo estos juegos suman puntos, con su tope por partida.
export const CATALOGO: Record<string, { categoria: string; titulo: string; max: number }> = {
  "en-vocab": { categoria: "ingles", titulo: "Vocabulario contra reloj", max: 2000 },
  "en-spelling": { categoria: "ingles", titulo: "Spelling bee", max: 1500 },
  "en-frases": { categoria: "ingles", titulo: "Completa y responde", max: 2000 }, // fusión con en-preguntas (openspec: juegos-fusion)
  "en-memorama": { categoria: "ingles", titulo: "Memorama inglés–español", max: 1000 },
  "en-ordena": { categoria: "ingles", titulo: "Ordena la oración (inglés)", max: 1000 },
  "en-tiempos": { categoria: "ingles", titulo: "Máquina del tiempo", max: 2000 }, // openspec: juegos-ingles-gramatica
  "en-preguntas": { categoria: "ingles", titulo: "Responde en inglés", max: 2000 },
  // cultura-conocimiento: Español y Maratón forman la sección «🧠 Cultura y Conocimiento», con 📜 Línea del tiempo.
  "es-ortografia": { categoria: "cultura", titulo: "Ortografía", max: 2000 },
  "es-acentos": { categoria: "cultura", titulo: "Acentos", max: 2000 },
  "es-sinonimos": { categoria: "cultura", titulo: "Sinónimos y antónimos", max: 2000 },
  "es-ordena": { categoria: "cultura", titulo: "Ordena la oración", max: 1000 },
  "cultura": { categoria: "cultura", titulo: "Maratón de cultura", max: 3000 },
  "cultura-linea": { categoria: "cultura", titulo: "Línea del tiempo", max: 3000 },
  "mente-calculo": { categoria: "mente", titulo: "Cálculo y secuencias", max: 2000 }, // fusión con mente-secuencias
  "mente-secuencias": { categoria: "mente", titulo: "Secuencias", max: 2000 },
  "mente-simon": { categoria: "mente", titulo: "Simón dice", max: 1500 },
  "mente-sopa": { categoria: "mente", titulo: "Sopa de letras", max: 1500 },
  "mente-sudoku": { categoria: "mente", titulo: "Sudoku", max: 2000 },
  "dragon-run": { categoria: "arcade", titulo: "Dragon Run", max: 2000 }, // en Arcade desde dragon-run-misiones
  "ajedrez": { categoria: "mente", titulo: "Ajedrez", max: 1000 }, // openspec: ajedrez
  "basta-es": { categoria: "clasicos", titulo: "Basta", max: 1500 },
  "basta-en": { categoria: "clasicos", titulo: "Basta en inglés", max: 1500 },
  "una": { categoria: "clasicos", titulo: "¡Una!", max: 1000 },
  "loteria": { categoria: "clasicos", titulo: "Lotería", max: 1000 },
  "poker": { categoria: "clasicos", titulo: "Póker Texas Hold'em", max: 1000 }, // openspec: poker
  "brisca": { categoria: "clasicos", titulo: "Brisca", max: 1000 }, // openspec: cartas-espanolas
  "conquian": { categoria: "clasicos", titulo: "Conquián", max: 1000 },
  "plataformas": { categoria: "arcade", titulo: "Axo y los 12 mundos", max: 2000 }, // openspec: juegos-plataformas-karts
  "karts": { categoria: "arcade", titulo: "Karts Turbo", max: 2000 },
  // juegos-tablero
  "damas": { categoria: "mente", titulo: "Damas", max: 1000 },
  "domino": { categoria: "clasicos", titulo: "Dominó", max: 1000 },
  "parchis": { categoria: "clasicos", titulo: "Parchís", max: 1000 },
  "naval": { categoria: "mente", titulo: "Batalla naval", max: 1000 },
  // juegos-salas-grandes
  "bingo": { categoria: "clasicos", titulo: "Bingo", max: 1000 },
  "blackjack": { categoria: "clasicos", titulo: "Blackjack (21)", max: 1000 },
  "dibuja": { categoria: "ingles", titulo: "Dibuja y adivina", max: 1000 },
  "futbolito": { categoria: "arcade", titulo: "Futbolito", max: 1000 }, // futbolito-billar
  "billar": { categoria: "arcade", titulo: "Billar bola 8", max: 1000 },
  "golf": { categoria: "arcade", titulo: "Golf", max: 1000 }, // golf
  "brigada": { categoria: "arcade", titulo: "Brigada Xalli", max: 1000 }, // brigada: por misión (puntos / 20, design.md §5)
  "futbol": { categoria: "arcade", titulo: "Fútbol Estelar 2010", max: 1000 }, // futbol-estelar (reemplaza a Futbolito en el menú; `futbolito` se queda por el historial)
  "futbolito-arena": { categoria: "arcade", titulo: "Futbolito Arena", max: 1000 }, // futbolito-arena (id nuevo: `futbolito` es el de barras)
};

const LIMITE_DIARIO = 100;
Object.assign(CATALOGO, CATALOGO_CLASICOS_RAPIDOS); // clasicos-rapidos: Gato, Conecta 4, Piedra-papel-tijera, Ahorcado y Serpientes
const MAX_PARTIDAS_GUARDADAS = 1000; // los totales salen del historial: 7 días × 100 al día caben
const MAX_SALA = 10_000; // tope por partida de sala (como el total final de la sala)
const MAX_INVITADOS = 500;
const RUTA_INVITADOS = "juegos/invitados.json";
export const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const APODO = /^[\p{L}\p{N} ]{2,20}$/u;

// Lunes (AAAA-MM-DD) de la semana de una fecha.
export function lunesDe(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

async function hash10(texto: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 10);
}

export async function resolverJugador(email: string, admin: string, ingles: FilaConUsuarios[], secundaria: FilaConUsuarios[], invitados: Invitados): Promise<Jugador | null> {
  if (admin && email === admin) return { id: "admin", nombre: "Profe", tipo: "admin" };
  const alumno = ingles.find((r) => r.userEmails.includes(email) && r.alumno)?.alumno;
  if (alumno) return { id: `a-${slugAlumno(alumno)}`, nombre: alumno, tipo: "alumno" };
  const sec = secundaria.find((r) => r.userEmails.includes(email));
  if (sec) {
    const nombre = sec.userNames[0]?.trim().split(/\s+/)[0] || "Alumno";
    return { id: `s-${slugAlumno(nombre)}`, nombre, tipo: "alumno" };
  }
  const inv = invitados[email];
  if (inv) return { id: `i-${await hash10(email)}`, nombre: inv.nombre, tipo: "invitado" };
  return null;
}

// Alta o regreso de un invitado (apodo, cupo de 500, reintentos por concurrencia). La usan POST /juegos/invitado y
// POST /juegos/registro (openspec: registro-directo-juegos). `nombre` ya validado con APODO.
export async function registrarInvitado(store: Store, email: string, nombre: string, ahora: string, docPrevio?: Doc<Invitados> | null):
  Promise<{ invitados: Invitados } | { error: string; status: number }> {
  for (let i = 0; i < 3; i++) {
    const doc = i === 0 && docPrevio !== undefined ? docPrevio : await store.get<Invitados>(RUTA_INVITADOS);
    const reg: Invitados = { ...(doc?.data ?? {}) };
    const previo = reg[email];
    if (!previo && Object.keys(reg).length >= MAX_INVITADOS) return { error: "cupo_lleno", status: 429 };
    reg[email] = previo
      ? { ...previo, nombre, ultimaVisita: ahora, visitas: previo.visitas + 1 }
      : { nombre, registradoEn: ahora, ultimaVisita: ahora, visitas: 1 };
    if (await store.put(RUTA_INVITADOS, reg, doc?.sha ?? null, `juegos: invitado ${previo ? "regresa" : "nuevo"}`)) {
      clearCacheJuegos();
      return { invitados: reg };
    }
  }
  return { error: "conflicto_escritura", status: 503 };
}

export interface DepsJuegos {
  store: Store;
  admin: string;
  filasIngles(): Promise<FilaConUsuarios[]>;
  filasSecundaria(): Promise<FilaConUsuarios[]>;
  hoy?: () => string; // AAAA-MM-DD en CDMX (inyectable en pruebas)
  ahora?: () => string; // ISO
  ms?: () => number; // reloj en ms para la caché de fotos (inyectable en pruebas)
  realtime?: ConfigRealtime; // Supabase Realtime para salas (openspec: salas-realtime)
  cuentas?: () => Promise<Cuenta[]>; // cuentas de acceso de Auth para la vista de jugadores (openspec: jugadores-admin)
}

// Semana de juegos en caché 30 s con single-flight (openspec: cache-estabilidad).
const cache = crearMemo<Semana[]>({ ttlMs: 30_000 });
const cacheJugadores = new Map<string, { t: number; j: Jugador; invitados: Invitados }>();
export function clearCacheJuegos() {
  cache.borrar();
  cacheJugadores.clear();
}

// Puntos por tipo (openspec: puntos-por-tipo): todo suma, separado en individuales y partidas (salas).
function conTotales(s: Semana): Semana {
  let ind = 0, sal = 0;
  for (const p of s.partidas) { if (p.modo === "sala") sal += p.puntos; else ind += p.puntos; }
  return { ...s, totalIndividual: ind, totalPartidas: sal, total: ind + sal };
}

type TipoRanking = "individual" | "partidas";
const puntosDe = (d: Semana, tipo: TipoRanking) => (tipo === "partidas" ? d.totalPartidas : d.totalIndividual) ?? 0;

// Con Juegos en Postgres, leerCarpeta es una sola consulta (openspec: ranking-juegos-populares).
function leerSemana(store: Store, lunes: string): Promise<Semana[]> {
  return cache.get(lunes, async () =>
    (await leerCarpeta<Semana>(store, `juegos/semanas/${lunes}`)).filter((d) => d.nombre.endsWith(".json")).map((d) => conTotales(d.data)));
}

// Juegos más jugados de la semana (openspec: ranking-juegos-populares): por jugadores distintos, luego partidas y
// título. Solo documentos de personas (los bots no envían partidas) y juegos del catálogo.
export interface JuegoPopular {
  pos: number;
  id: string;
  titulo: string;
  jugadores: number;
  partidas: number;
  mejor: { nombre: string; puntos: number } | null;
}
const TIPOS_PERSONA = new Set(["alumno", "invitado", "admin"]);
export function juegosPopulares(semana: Semana[]): JuegoPopular[] {
  const por = new Map<string, { ids: Set<string>; partidas: number; mejor: { nombre: string; puntos: number; en: string } | null }>();
  for (const d of semana) {
    if (!TIPOS_PERSONA.has(d.tipo)) continue;
    for (const p of d.partidas) {
      if (!CATALOGO[p.juego]) continue;
      const g = por.get(p.juego) ?? { ids: new Set<string>(), partidas: 0, mejor: null };
      g.ids.add(d.id);
      g.partidas++;
      if (p.puntos > 0 && (!g.mejor || p.puntos > g.mejor.puntos || (p.puntos === g.mejor.puntos && p.en < g.mejor.en))) {
        g.mejor = { nombre: d.nombre, puntos: p.puntos, en: p.en };
      }
      por.set(p.juego, g);
    }
  }
  return [...por].map(([id, g]) => ({ id, titulo: CATALOGO[id].titulo, jugadores: g.ids.size, partidas: g.partidas, mejor: g.mejor && { nombre: g.mejor.nombre, puntos: g.mejor.puntos } }))
    .sort((a, b) => b.jugadores - a.jugadores || b.partidas - a.partidas || a.titulo.localeCompare(b.titulo, "es-MX"))
    .map((x, i) => ({ pos: i + 1, ...x }));
}
// Se calcula una vez por carga de la semana: la llave es el arreglo que guarda la caché.
const memoPopulares = new WeakMap<Semana[], JuegoPopular[]>();
function populares(semana: Semana[]): JuegoPopular[] {
  let r = memoPopulares.get(semana);
  if (!r) memoPopulares.set(semana, r = juegosPopulares(semana));
  return r;
}

// Solo entran al ranking de un tipo quienes jugaron al menos una partida de ese tipo (aunque sea con 0 puntos).
const jugoTipo = (d: Semana, tipo: TipoRanking) => d.partidas.some((p) => (p.modo === "sala") === (tipo === "partidas"));
function ordenar(docs: Semana[], tipo: TipoRanking = "individual") {
  return docs.filter((d) => jugoTipo(d, tipo))
    .sort((a, b) => puntosDe(b, tipo) - puntosDe(a, tipo) || (a.actualizado || "").localeCompare(b.actualizado || ""));
}

function posicionDe(docs: Semana[], id: string, tipo: TipoRanking = "individual"): number | null {
  const i = ordenar(docs, tipo).findIndex((d) => d.id === id);
  return i === -1 ? null : i + 1;
}

export async function handleJuegos(req: Request, sub: string, correo: string, deps: DepsJuegos, json: Json): Promise<Response> {
  // GET /juegos/foto/<token> → imagen del avatar, sin correo (un <img> no manda encabezados).
  const mFoto = sub.match(/^\/foto\/([0-9a-f]{24})$/);
  if (mFoto && req.method === "GET") {
    const ms = deps.ms ? deps.ms() : Date.now();
    let memo = cacheFotos.get(mFoto[1]);
    if (!memo || ms - memo.t >= TTL_FOTO_MS) {
      memo = { t: ms, b: bytesJpeg((await deps.store.get<Foto>(rutaFoto(mFoto[1])))?.data?.imagen) };
      cacheFotos.set(mFoto[1], memo);
    }
    const bytes = memo.b;
    if (!bytes) return json({ error: "not_found" }, 404);
    return new Response(bytes, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" } });
  }
  const email = (correo || "").trim().toLowerCase();
  if (!email) return json({ error: "missing_email" }, 400);
  const hoy = deps.hoy ? deps.hoy() : mxToday();
  const ahora = deps.ahora ? deps.ahora() : new Date().toISOString();
  const store = deps.store;
  // Identidad en caché 60 s: las partidas sondean cada pocos segundos y no deben golpear Notion cada vez.
  const memo = cacheJugadores.get(email);
  if (sub !== "/invitado" && sub !== "/invitados" && memo && Date.now() - memo.t < 60_000) return await rutasDeJugador(req, sub, memo.j, deps, hoy, ahora, json, memo.invitados);
  const invDoc = await store.get<Invitados>(RUTA_INVITADOS);
  const invitados = invDoc?.data ?? {};
  const [ingles, secundaria] = await Promise.all([deps.filasIngles(), deps.filasSecundaria()]);

  // POST /juegos/invitado → registro o entrada de invitado
  if (sub === "/invitado" && req.method === "POST") {
    let body: { nombre?: unknown; acepto?: unknown } = {};
    try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
    if (!CORREO.test(email)) return json({ error: "correo_invalido" }, 400);
    const conocido = await resolverJugador(email, deps.admin, ingles, secundaria, {});
    if (conocido) return json({ ya: true, jugador: conocido });
    const nombre = typeof body.nombre === "string" ? body.nombre.trim().replaceAll(/\s+/g, " ") : "";
    if (body.acepto !== true) return json({ error: "debe_aceptar" }, 400);
    if (!APODO.test(nombre)) return json({ error: "apodo_invalido" }, 400);
    const r = await registrarInvitado(store, email, nombre, ahora, invDoc);
    if ("error" in r) return json({ error: r.error }, r.status);
    return json({ ya: false, jugador: await resolverJugador(email, deps.admin, ingles, secundaria, r.invitados) });
  }

  const base = await resolverJugador(email, deps.admin, ingles, secundaria, invitados);
  if (!base) return json({ error: "no_registrado" }, 403);
  const [perfil, nicks] = await Promise.all([store.get<Avatar>(rutaPerfil(base.id)), store.get<Nicks>(RUTA_NICKS)]);
  const nick = nicks?.data?.[base.id];
  const jugador: Jugador = { ...base, ...(nick ? { nombre: nick, nombreReal: base.nombre } : {}), avatar: perfil?.data ?? avatarPorDefecto(base.id) };
  cacheJugadores.set(email, { t: Date.now(), j: jugador, invitados });
  return await rutasDeJugador(req, sub, jugador, deps, hoy, ahora, json, invitados);
}

// Petición de un jugador ya identificado, compartida por sus rutas.
interface CtxJugador {
  req: Request;
  jugador: Jugador;
  deps: DepsJuegos;
  store: Store;
  ahora: string;
  lunes: string;
  json: Json;
  invitados: Invitados;
}

// POST /juegos/nick { nick } → nick del jugador; vacío lo quita (openspec: nick-jugadores).
async function guardarNick(c: CtxJugador): Promise<Response> {
  const { req, jugador, store, lunes, json } = c;
  let body: { nick?: unknown } = {};
  try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
  const nick = typeof body.nick === "string" ? body.nick.trim().replaceAll(/\s+/g, " ") : "";
  if (nick && !APODO.test(nick)) return json({ error: "nick_invalido" }, 400);
  let guardado = false;
  for (let i = 0; i < 3 && !guardado; i++) {
    const doc = await store.get<Nicks>(RUTA_NICKS);
    const nicks: Nicks = { ...(doc?.data ?? {}) };
    if (nick) nicks[jugador.id] = nick; else delete nicks[jugador.id];
    guardado = await store.put(RUTA_NICKS, nicks, doc?.sha ?? null, `juegos: nick de ${jugador.id}`);
  }
  if (!guardado) return json({ error: "conflicto_escritura" }, 503);
  const real = jugador.nombreReal ?? jugador.nombre;
  const nuevo: Jugador = { id: jugador.id, nombre: nick || real, tipo: jugador.tipo, ...(nick ? { nombreReal: real } : {}), avatar: jugador.avatar };
  // Que el ranking lo muestre ya: actualizar la semana si existe.
  const ruta = `juegos/semanas/${lunes}/${jugador.id}.json`;
  for (let i = 0; i < 3; i++) {
    const doc = await store.get<Semana>(ruta);
    if (!doc || await store.put(ruta, { ...doc.data, nombre: nuevo.nombre }, doc.sha, `juegos: nick de ${jugador.id}`)) break;
  }
  clearCacheJuegos();
  invalidarRanking(); // un nick nuevo vuelve a «pendiente» en el ranking de Inglés (openspec: rpg-fase2-ingles)
  return json({ ok: true, jugador: nuevo });
}

// POST /juegos/avatar → cambiar personaje y color (solo de la lista)
async function cambiarAvatar(c: CtxJugador): Promise<Response> {
  const { req, jugador, store, ahora, lunes, json } = c;
  let body: { emoji?: unknown; color?: unknown } = {};
  try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
  if (!AVATARES.includes(String(body.emoji)) || !COLORES.includes(String(body.color))) return json({ error: "avatar_invalido" }, 400);
  const avatar: Avatar = { emoji: String(body.emoji), color: String(body.color) }; // elegir personaje quita la foto
  await guardarAvatar(store, jugador, avatar, lunes, ahora, jugador.nombre);
  return json({ ok: true, avatar });
}

// POST /juegos/foto → subir foto como avatar (con permiso de mamá, papá o tutor)
async function subirFoto(c: CtxJugador): Promise<Response> {
  const { req, jugador, store, ahora, lunes, json } = c;
  let body: { imagen?: unknown; acepto?: unknown } = {};
  try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
  if (body.acepto !== true) return json({ error: "debe_aceptar" }, 400);
  if (!bytesJpeg(body.imagen)) return json({ error: "imagen_invalida" }, 400);
  const token = nuevoToken();
  const foto: Foto = { id: jugador.id, nombre: jugador.nombre, imagen: String(body.imagen), en: ahora };
  if (!await store.put(rutaFoto(token), foto, null, `juegos: foto de ${jugador.nombre}`)) return json({ error: "conflicto_escritura" }, 503);
  const base = jugador.avatar ?? avatarPorDefecto(jugador.id);
  const avatar: Avatar = { emoji: base.emoji, color: base.color, foto: token };
  await guardarAvatar(store, jugador, avatar, lunes, ahora, jugador.nombre);
  return json({ ok: true, avatar });
}

// GET /juegos/fotos y POST /juegos/fotos/quitar → moderación de fotos (solo admin). null: otro método, sigue la búsqueda
// de ruta.
async function moderarFotos(c: CtxJugador, sub: string): Promise<Response | null> {
  const { req, jugador, store, ahora, lunes, json } = c;
  if (jugador.tipo !== "admin") return json({ error: "solo_admin" }, 403);
  const idx = (await store.get<IndiceFotos>(RUTA_INDICE_FOTOS))?.data ?? {};
  if (sub === "/fotos" && req.method === "GET") {
    return json({ fotos: Object.entries(idx).map(([id, f]) => ({ id, ...f })).sort((a, b) => b.en.localeCompare(a.en)) });
  }
  if (sub === "/fotos/quitar" && req.method === "POST") {
    let body: { id?: unknown } = {};
    try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
    const id = String(body.id || "");
    const f = idx[id];
    if (!f) return json({ error: "not_found" }, 404);
    const perfil = (await store.get<Avatar>(rutaPerfil(id)))?.data ?? avatarPorDefecto(id);
    const otro: Jugador = { id, nombre: f.nombre, tipo: "alumno", avatar: { ...perfil, foto: perfil.foto ?? f.token } };
    await guardarAvatar(store, otro, { emoji: perfil.emoji, color: perfil.color }, lunes, ahora, `${f.nombre} (admin)`);
    return json({ ok: true });
  }
  return null;
}

// GET /juegos/admin/resumen → jugadores y partidas de la semana (solo admin, sin correos)
async function resumenAdmin(c: CtxJugador): Promise<Response> {
  const { req, jugador, store, lunes, json } = c;
  if (jugador.tipo !== "admin") return json({ error: "solo_admin" }, 403);
  const semana = new URL(req.url).searchParams.get("semana") || lunes;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(semana)) return json({ error: "semana_invalida" }, 400);
  const l = lunesDe(semana);
  const docs = [...await leerSemana(store, l)].sort((a, b) => b.total - a.total);
  const jugadores = docs.map((d) => ({ nombre: d.nombre, tipo: d.tipo, total: d.total, totalIndividual: d.totalIndividual, totalPartidas: d.totalPartidas, mejores: d.mejores, partidas: d.partidas.length, ultima: d.partidas.at(-1)?.en ?? null, avatar: d.avatar ?? avatarPorDefecto(d.id) }));
  const catalogo = Object.fromEntries(Object.entries(CATALOGO).map(([id, d]) => [id, d.titulo]));
  return json({ semana: l, jugadores, salas: await resumenSalas(store, l), catalogo });
}

const enteroEn = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
// Puntos de una partida de sala (la sala existe, es de este juego, ya empezó y el jugador está dentro): en una copa de
// Karts, a lo más los de la tabla del servidor (karts-copa-en-sala); en una carrera suelta (karts o Axo), los del podio
// del servidor (karts-salida-y-puntos; 409 carrera_en_curso si falta alguien); en lo demás, los de la página con tope.
async function puntosDeSala(c: CtxJugador, juego: string, sala: string, puntos: unknown): Promise<number | Response> {
  const { jugador, store, ahora, json } = c;
  if (!/^[A-Z]{4}$/.test(sala)) return json({ error: "sala_invalida" }, 400);
  const sd = (await store.get<{ juego: string; inicio: number | null }>(`juegos/salas/${sala}/sala.json`))?.data;
  if (!sd || sd.juego !== juego || sd.inicio === null) return json({ error: "sala_invalida" }, 400);
  if (!(await store.get(`juegos/salas/${sala}/${jugador.id}.json`))) return json({ error: "no_en_sala" }, 403);
  const t = Date.parse(ahora);
  const topeCopa = juego === "karts" ? await topeRankingCopa(store, sala, jugador.id, t) : null;
  if (topeCopa !== null) return enteroEn(puntos, topeCopa);
  const delResultado = PUNTOS_DEL_RESULTADO[juego]; // futbolito-arena y brigada: del resultado del servidor
  const arena = delResultado ? await delResultado(store, sala, jugador.id) : null;
  if (arena === "pendiente") return json({ error: "resultado_pendiente" }, 409);
  if (arena !== null) return arena;
  const delServidor = juego in CARRERAS ? await rankingCarreraSala(store, sala, jugador.id, t) : null;
  if (delServidor === "en_curso") return json({ error: "carrera_en_curso" }, 409);
  return delServidor ?? enteroEn(puntos, MAX_SALA);
}

// POST /juegos/partida → guardar puntos (con tope) y actualizar el mejor por juego
async function guardarPartida(c: CtxJugador): Promise<Response> {
  const { req, jugador, store, ahora, lunes, json } = c;
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return json({ error: "json_invalido" }, 400); }
  const juego = String(body.juego || "");
  const def = CATALOGO[juego];
  if (!def) return json({ error: "juego_invalido" }, 400);
  if (typeof body.puntos !== "number" || !Number.isFinite(body.puntos)) return json({ error: "puntos_invalidos" }, 400);
  const entero = enteroEn;
  const sala = body.sala === undefined ? null : String(body.sala);
  const puntos = sala === null ? entero(body.puntos, def.max) : await puntosDeSala(c, juego, sala, body.puntos);
  if (puntos instanceof Response) return puntos;
  const nueva: Partida = {
    juego, puntos, ...(sala ? { modo: "sala" as const, sala } : {}), aciertos: entero(body.aciertos, 1000), total: entero(body.total, 1000),
    segundos: entero(body.segundos, 36000), en: ahora,
  };
  const ruta = `juegos/semanas/${lunes}/${jugador.id}.json`;
  for (let i = 0; i < 3; i++) {
    const doc = await store.get<Semana>(ruta);
    const s: Semana = doc?.data ?? { id: jugador.id, nombre: jugador.nombre, tipo: jugador.tipo, partidas: [], mejores: {}, total: 0 };
    if (s.partidas.filter((p) => p.en.slice(0, 10) === ahora.slice(0, 10)).length >= LIMITE_DIARIO) return json({ error: "limite_diario" }, 429);
    if (sala && s.partidas.some((p) => p.sala === sala)) return json({ error: "ya_guardada" }, 409);
    const anterior = s.mejores[juego] ?? 0;
    const nuevoRecord = nueva.puntos > anterior;
    s.nombre = jugador.nombre;
    s.avatar = jugador.avatar;
    s.partidas = [...s.partidas, nueva].slice(-MAX_PARTIDAS_GUARDADAS);
    s.mejores = { ...s.mejores, [juego]: Math.max(anterior, nueva.puntos) };
    s.actualizado = ahora;
    const t = conTotales(s);
    if (await store.put(ruta, t, doc?.sha ?? null, `juegos: ${jugador.nombre} ${juego} ${nueva.puntos}${sala ? ` (sala ${sala})` : ""}`)) {
      cache.borrar(lunes);
      const docs = await leerSemana(store, lunes);
      const tipo: TipoRanking = sala ? "partidas" : "individual";
      return json({
        guardado: true, puntos: nueva.puntos, modo: sala ? "sala" : "individual", mejor: t.mejores[juego], nuevoRecord,
        totalIndividual: t.totalIndividual, totalPartidas: t.totalPartidas, total: t.total, pos: posicionDe(docs, jugador.id, tipo), semana: lunes,
      });
    }
  }
  return json({ error: "conflicto_escritura" }, 503);
}

// GET /juegos/ranking/juegos → juegos más jugados de la semana, sin correos (openspec: ranking-juegos-populares)
async function rankingJuegos(c: CtxJugador): Promise<Response> {
  const { req, store, lunes, json } = c;
  const semana = new URL(req.url).searchParams.get("semana") || lunes;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(semana)) return json({ error: "semana_invalida" }, 400);
  const l = lunesDe(semana);
  const docs = await leerSemana(store, l);
  return json({ semana: l, jugadores: docs.filter((d) => d.partidas.length && TIPOS_PERSONA.has(d.tipo)).length, juegos: populares(docs) });
}

// GET /juegos/ranking → top 20 de la semana y la posición propia
async function ranking(c: CtxJugador): Promise<Response> {
  const { req, jugador, store, lunes, json } = c;
  const q = new URL(req.url).searchParams;
  const semana = q.get("semana") || lunes;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(semana)) return json({ error: "semana_invalida" }, 400);
  const tipo = (q.get("tipo") || "individual") as TipoRanking;
  if (tipo !== "individual" && tipo !== "partidas") return json({ error: "tipo_invalido" }, 400);
  const todos = await leerSemana(store, lunesDe(semana));
  const docs = ordenar(todos, tipo);
  const top = docs.slice(0, 20).map((d, i) => ({
    pos: i + 1, nombre: d.nombre, tipo: d.tipo, total: puntosDe(d, tipo), totalIndividual: d.totalIndividual ?? 0, totalPartidas: d.totalPartidas ?? 0,
    juegos: Object.keys(d.mejores).length, partidas: d.partidas.filter((p) => (p.modo === "sala") === (tipo === "partidas")).length,
    yo: d.id === jugador.id, avatar: d.avatar ?? avatarPorDefecto(d.id),
  }));
  const mio = todos.find((d) => d.id === jugador.id);
  return json({
    semana: lunesDe(semana), tipo, top, jugadores: docs.length,
    yo: { pos: posicionDe(todos, jugador.id, tipo), total: mio ? puntosDe(mio, tipo) : 0, totalIndividual: mio?.totalIndividual ?? 0, totalPartidas: mio?.totalPartidas ?? 0, mejores: mio?.mejores ?? {} },
  });
}

// GET /juegos/yo → jugador, mejores de la semana y catálogo
async function verYo(c: CtxJugador): Promise<Response> {
  const { jugador, store, lunes, json } = c;
  const docs = await leerSemana(store, lunes);
  const mio = docs.find((d) => d.id === jugador.id);
  const catalogo = Object.entries(CATALOGO).map(([id, d]) => ({ id, ...d }));
  return json({
    jugador, semana: lunes, total: mio?.total ?? 0, totalIndividual: mio?.totalIndividual ?? 0, totalPartidas: mio?.totalPartidas ?? 0,
    mejores: mio?.mejores ?? {}, pos: posicionDe(docs, jugador.id), posPartidas: posicionDe(docs, jugador.id, "partidas"), catalogo, avatares: { emojis: AVATARES, colores: COLORES },
  });
}

// GET /juegos/jugadores → todos los jugadores y los registros pendientes (solo admin, openspec: jugadores-admin).
async function listarJugadores(c: CtxJugador): Promise<Response> {
  const { jugador, deps, store, lunes, json, invitados } = c;
  if (jugador.tipo !== "admin") return json({ error: "solo_admin" }, 403);
  const [docs, ingles, secundaria] = await Promise.all([leerSemana(store, lunes), deps.filasIngles(), deps.filasSecundaria()]);
  let cuentas: Cuenta[] = [], cuentasError = false;
  try { cuentas = deps.cuentas ? await deps.cuentas() : []; } catch (e) { cuentasError = true; console.error("cuentas:", e instanceof Error ? e.message : e); }
  const nicks = (await store.get<Nicks>(RUTA_NICKS))?.data ?? {};
  const r = await armarJugadores({ admin: deps.admin, ingles, secundaria, invitados, semana: docs, cuentas, nicks });
  return json({ semana: lunes, ...r, cuentasError });
}

// GET /juegos/invitados → solo admin: lista para análisis (con correos)
async function listarInvitados(c: CtxJugador): Promise<Response> {
  const { jugador, store, lunes, json, invitados } = c;
  if (jugador.tipo !== "admin") return json({ error: "solo_admin" }, 403);
  const docs = await leerSemana(store, lunes);
  const lista = await Promise.all(Object.entries(invitados).map(async ([correo, inv]) => {
    const id = `i-${await hash10(correo)}`;
    return { email: correo, ...inv, puntosSemana: docs.find((d) => d.id === id)?.total ?? 0 };
  }));
  lista.sort((a, b) => b.ultimaVisita.localeCompare(a.ultimaVisita));
  return json({ semana: lunes, total: lista.length, invitados: lista });
}

async function rutasDeJugador(req: Request, sub: string, jugador: Jugador, deps: DepsJuegos, hoy: string, ahora: string, json: Json, invitados: Invitados): Promise<Response> {
  const store = deps.store;
  const lunes = lunesDe(hoy);
  const c: CtxJugador = { req, jugador, deps, store, ahora, lunes, json, invitados };

  if (sub === "/nick" && req.method === "POST") return await guardarNick(c);
  if (sub === "/avatar" && req.method === "POST") return await cambiarAvatar(c);
  if (sub === "/foto" && req.method === "POST") return await subirFoto(c);
  if (sub === "/fotos" || sub === "/fotos/quitar") {
    const r = await moderarFotos(c, sub);
    if (r) return r;
  }

  // /juegos/sala… → partidas multijugador (server/juegos/salas.ts)
  if (sub === "/sala" || sub.startsWith("/sala/")) return await handleSalas(req, sub.slice("/sala".length), jugador, store, ahora, json, lunes, deps.realtime);

  // GET/PUT /juegos/progreso/<juego> → avance individual de los juegos de Arcade (server/juegos/progreso.ts)
  if (sub.startsWith("/progreso/")) return await handleProgreso(req, sub.slice("/progreso".length), jugador, store, ahora, json);

  if (sub === "/admin/resumen" && req.method === "GET") return await resumenAdmin(c);
  if (sub === "/partida" && req.method === "POST") return await guardarPartida(c);
  if (sub === "/ranking/juegos" && req.method === "GET") return await rankingJuegos(c);
  if (sub === "/ranking" && req.method === "GET") return await ranking(c);
  if (sub === "/yo" && req.method === "GET") return await verYo(c);
  if (sub === "/jugadores" && req.method === "GET") return await listarJugadores(c);
  if (sub === "/invitados" && req.method === "GET") return await listarInvitados(c);

  return json({ error: "not_found" }, 404);
}
