// Repositorio separado por área (openspec: separar-juegos-y-clases): juegos y clases (Inglés y Secundaria) no se
// importan entre sí; lo compartido vive en server/. Las páginas siguen en la raíz con la misma URL.
import { assert, assertEquals } from "jsr:@std/assert@1";

const raiz = new URL("../", import.meta.url);

function importsDe(carpeta: string): { archivo: string; destino: string }[] {
  const out: { archivo: string; destino: string }[] = [];
  for (const e of Deno.readDirSync(new URL(carpeta, raiz))) {
    if (!e.isFile || !e.name.endsWith(".ts")) continue;
    const texto = Deno.readTextFileSync(new URL(carpeta + e.name, raiz));
    for (const m of texto.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) {
      out.push({ archivo: carpeta + e.name, destino: new URL(m[1], new URL(carpeta + e.name, raiz)).pathname });
    }
  }
  return out;
}

Deno.test("áreas: server/juegos no importa de server/clases, ni al revés", () => {
  const cruzados = [
    ...importsDe("server/juegos/").filter((i) => i.destino.includes("/server/clases/")),
    ...importsDe("server/clases/").filter((i) => i.destino.includes("/server/juegos/")),
  ];
  assertEquals(cruzados, []);
});

Deno.test("áreas: lo compartido de server/ no depende de juegos ni de clases (salvo main.ts, que los une)", () => {
  const compartido = importsDe("server/").filter((i) => !i.archivo.endsWith("_test.ts") && !i.archivo.endsWith("/main.ts"));
  assertEquals(compartido.filter((i) => /\/server\/(juegos|clases)\//.test(i.destino)), []);
});

Deno.test("áreas: las páginas siguen en la raíz y cargan sus archivos desde clases/ y juegos/", () => {
  for (const p of ["index.html", "ingles.html", "secundaria.html", "juegos.html"]) {
    assert(Deno.statSync(new URL(p, raiz)).isFile, p);
  }
  const ingles = Deno.readTextFileSync(new URL("ingles.html", raiz));
  assert(ingles.includes('src="clases/ingles/app.js'), "ingles.html carga clases/ingles/");
  assert(ingles.includes('src="clases/secundaria/secundaria.js'), "ingles.html carga clases/secundaria/");
  for (const viejo of ["ingles/app.js", "ingles/secundaria.js"]) {
    assert(!new RegExp(`["']${viejo}`).test(ingles), "sin rutas viejas: " + viejo);
  }
});
