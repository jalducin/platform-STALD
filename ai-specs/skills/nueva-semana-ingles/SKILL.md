---
name: nueva-semana-ingles
description: Prepara, valida y sube la clase de Inglés de la semana siguiente (actividades mar/jue, examen vie, refuerzo sáb, Meet dom con guion y presentación, y tres de Tecnología e IA jue/sáb/dom) al repo privado de datos. Úsala cuando pidan "armar/cargar la semana N", "la clase de la próxima semana" o den temas nuevos de Inglés.
author: platform-STALD
version: 1.0.0
---

# nueva-semana-ingles

Flujo para armar la clase de la semana siguiente, normalmente el fin de semana anterior. Spec:
`openspec/changes/nueva-semana-ingles` (capability `carga-semanal`). El formato de cada JSON está en
[docs/data-model.md](../../../docs/data-model.md) § "Actividades semanales". No lo copies aquí; léelo.

## Reglas que no se rompen

- **Privacidad.** El contenido (con respuestas) va solo al repo **privado** `jalducin/platform-STALD-data`.
  Trabaja en su copia del scratchpad, nunca dentro del repo público. No se permiten nombres ni correos de
  alumnos o alumnas en ningún texto. El correo de admin no se escribe en archivos.
- **No subir sin validación sin errores** (`server/clases/validar_semana.ts`) **ni sin la aprobación del usuario.**
- **El examen del viernes queda bloqueado hasta su día**: `disponibleDesde` = su fecha.
- **Lenguaje inclusivo**: "alumnos y alumnas", "compañero o compañera".
- Instrucciones en español; contenido en inglés; nivel A1 salvo que el usuario diga otro.

## Paso 1: Fechas y temas

1. Calcula el **lunes siguiente** con la fecha real (no de memoria), porque es el id de la semana. Días:
   - mar: `act-<fecha>`
   - jue: `act-<fecha>`
   - vie: `examen-<fecha>`
   - sáb: `refuerzo-<fecha>`
   - dom: `meet-<fecha>` (solo la clase y el material del profe, **sin reto**)
   - jue, sáb y dom: `tec-<fecha>` (Tecnología e IA 1, 2 y 3; todas disponibles desde el jueves)
2. Pide o confirma los temas de martes, jueves y domingo (texto o fotos del libro). Pregunta por días sin
   clase; si hay alguno, ajusta la semana. El validador avisará que el día no sigue el patrón, y eso es
   aceptable.
3. Si faltan, pide el enlace y la hora del Meet (`meetUrl`, `hora`).

## Paso 2: Repo de datos y avance del grupo

```bash
DATA=<scratchpad>/data
[ -d "$DATA/.git" ] && git -C "$DATA" pull -q || gh repo clone jalducin/platform-STALD-data "$DATA"
curl -s "https://stald.jalducin.deno.net/ingles/actividades?email=<correo-admin>"   # pedirlo si no lo sabes
```

- De la respuesta de admin, `resumen[alumno].temasAReforzar` indica qué temas débiles repasar. Mételos en
  la actividad del martes como mini-repaso (2–3 ejercicios) y en el guion del domingo.
- Revisa la semana anterior en `$DATA/contenido/` para no repetir ejercicios y mantener el estilo.

## Paso 3: Generar los 9 JSON

Escribe un generador en `$DATA/herramientas/semana-<lunes>/`. Usa como modelo
`herramientas/semana-2026-09-28/` (`gen_semana1.py` y `gen_meet.py`). El generador escribe:

| Archivo | Contenido clave |
|---|---|
| `contenido/semanas/<lunes>.json` | `id` = lunes, `titulo` "Semana N · <tema>", 8 `elementos` `{ id, tipo, fecha }` (los `tec-` como `actividad`) |
| `actividades/act-<mar>.json`, `act-<jue>.json` | `disponibleDesde` = lunes, `intentos` 2, `preguntasPorIntento` 12 (el intento 2 es corrección de los mismos ejercicios), banco ≥ 36 (≥ 12 por tema) para variar entre alumnos y alumnas, 2–3 `temas`, `teoria` (tablas + puntos), `tips` (≥ 2 `libreta` y ≥ 2 `video`) |
| `examenes/examen-<vie>.json` | `disponibleDesde` = `fechaLimite` = viernes, `intentos` 2 con `segundaOportunidad` = domingo (2.ª oportunidad con preguntas nuevas; cuenta la mejor), `preguntasPorIntento` 20, banco ~40 **nuevo** que cubra todos los temas de mar y jue (con 40, la 2.ª oportunidad cambia hasta 20 preguntas) |
| `actividades/refuerzo-<sáb>.json` | `basadoEn` examen del viernes, `respaldo` `diagnostico-a1`, `bancoDe` [act mar, act jue, examen], `mapeoTemas` (tema del examen o del diagnóstico → tema del refuerzo), `temas` de la semana, `banco: []` |
| `actividades/meet-<dom>.json` | Solo material del profe: `guion` (bloques con `tiempo`, `titulo`, `objetivo`, `pasos`), `teoria` de lo nuevo, `tips` y `presentacion.diapositivas`. **Sin `banco` ni reto** (cambio `meet-sin-reto`): alumnos y alumnas solo ven el enlace |
| `actividades/tec-<jue>.json`, `tec-<sáb>.json`, `tec-<dom>.json` | Tecnología e IA para el trabajo y la vida diaria, ligada a la gramática de la semana (bases de IA generativa, prompts en inglés y uso seguro, la gramática con tecnología…). `disponibleDesde` = jueves, `intentos` 2, `preguntasPorIntento` 10, banco ~20, 2 `temas`, `teoria` y `tips` con ≥ 2 `libreta`, videos y **documentación oficial verificada** (`{ tipo: "lectura", texto, url }`; comprobar cada URL con curl) |

Cada bloque de `teoria` puede llevar un **`diagrama`** opcional para explicar con un dibujo (`flujo`, `ciclo`, `capas`,
`ramas` o `comparar`; 2–8 `pasos`); formato y límites en `docs/data-model.md` § `teoria[].diagrama`. El validador lo revisa.

Cada **tema** lleva `retroalimentacion` con `fortaleza`, `en-progreso` y `debilidad`. Cada **ejercicio**
lleva:
- `id` único con prefijo del archivo, `tema`, `enunciado` y `explicacion`;
- tipo `opcion` con `opciones` + `correcta`, o tipo `escribir` con `aceptadas`, que incluye variantes
  como contracciones ("don't", "do not").

Mezcla alrededor de 70 % `opcion` y 30 % `escribir`. La plataforma baraja las preguntas pero **no las opciones**:
reparte la posición de la respuesta correcta.

**Material para descargar (PDF):** si el profe pide una guía de estudio, va en el repo público con su fuente HTML
(`herramientas/clases/material-ingles/`, ver [docs/data-model.md](../../../docs/data-model.md) § "Material de estudio en PDF").
Enlázala en la actividad con un tip `lectura` y sube el repo de datos solo cuando Pages ya sirva el PDF.
Las guías son **mensuales**: mes 1 de 14 páginas (temas ligeros) y, **desde el mes 2, 20 páginas**; compactas para la
libreta, con ejercicios y respuestas al final, y recuadros «🤖 Practica con IA» en los temas que el grupo necesita
reforzar según sus resultados. **Toda guía nueva va también en el catálogo `clases/ingles/material/indice.json`** (con `mes`
y las `paginas` que imprime `generar-pdf.ts`): así queda siempre en «📚 Material de estudio», aunque la actividad
venza. Pasos completos en el mismo § de `docs/data-model.md` («Cómo agregar una guía nueva»).

**Ejercicios estilo Busuu / Duolingo (opcionales, sin IA):** para hacerlas más didácticas, cambia algunos
ejercicios por estos tipos (formato completo en `docs/data-model.md`):
- `ordenar` (armar la oración con fichas): `palabras` en el orden correcto, `distractores?` y `aceptadas?` (otros
  órdenes válidos). Las fichas no se repiten entre `palabras` y `distractores`; no hace falta barajarlas, porque las
  baraja el servidor. Con `audio` sirve de dictado: «Escucha y ordena lo que oyes».
- `emparejar` (unir pares): `pares` de 3 a 6 `[inglés, español]`, sin textos repetidos en cada lado. Ideal para
  vocabulario y pronombres.

Úsalos en actividades, refuerzo y tecnología (1 o 2 por tema), no en lugar de toda la práctica escrita. El
validador (`validar_semana.ts`) revisa ambos.

**Diapositivas soportadas** (`ingles.html`):
- `portada`, `agenda`, `retro` (automática, sin nombres);
- `teoria` con `ref` = índice en `teoria`;
- `practica` (`instrucciones`, `frases`), `juego` (`reglas`);
- `libreta`, `cierre` (la diapositiva `reto` existe solo para Meet viejos; ya no se usa).

Orden sugerido: portada → agenda → retro → (teoría → práctica)× → juego → libreta → cierre.

## Paso 4: Validar

```bash
npx -y deno run --allow-read server/clases/validar_semana.ts "$DATA" <lunes>
```

Debe salir con **0 errores** (código 0). Corrige y repite. Revisa los avisos. "Falta meetUrl" se acepta
si el usuario aún no lo tiene; recuérdaselo. Revisa a mano que ningún enunciado mencione a alguien del
grupo.

Vista previa local opcional (misma copia, sin tocar producción):

```bash
DATA_DIR="$DATA" ROWS_FIXTURE=<fixture> SUPER_ADMIN_EMAIL=admin@example.com PERMITIR_HOY=1 PORT=8787 npx -y deno run -A server/main.ts
curl "http://127.0.0.1:8787/ingles/actividades/act-<mar>?email=admin@example.com&hoy=<mar>"
```

## Paso 5: Resumen y aprobación

Muestra al usuario una tabla por día con título, temas, número de ejercicios e intentos. Agrega los temas
de repaso tomados del avance, los avisos del validador y 2–3 ejercicios de muestra. **Espera su "va".**

## Paso 6: Subir y verificar

```bash
git -C "$DATA" add -A && git -C "$DATA" commit -m "contenido: semana N (<lunes>)" && git -C "$DATA" push
```

- Antes del lunes, la lista de producción no debe incluir nada de la semana nueva, porque se publica sola
  su lunes. Compruébalo con el `curl` de admin del paso 2.
- El lunes, si el usuario lo pide, confirma que aparece: `semana` = `<lunes>` y 5 elementos nuevos.
- Recuerda al usuario el enlace y la hora del Meet si faltan. Se editan en `meet-<dom>.json`, y el
  servidor lo toma en menos de un minuto.

## Ruta del profe

El 2026-10-17 se eliminó la ruta B1 → C1 del profe (`contenido/profe/` y `herramientas/profe-mes-1/` del repo de datos;
cambio `profe-semanas-del-grupo`). En `ingles.html?modo=profe` resuelve **las mismas actividades de la semana del grupo**
(actividades, examen, refuerzo y Tecnología e IA, sin el Meet), abiertas desde que se suben y con fecha límite el día
antes de que abran al grupo: basta con subir la semana del grupo. Si además tiene ruta propia en `contenido/profe/`
(desde el 2026-10-18, de IA), «Esta semana» muestra los dos bloques, «🎓 Mis clases» y «👥 Inglés con el grupo»
(cambio `profe-grupo-y-ruta-ia`; formato del plan en `docs/data-model.md`).

- Su ruta propia va **a su ritmo** (cambio `profe-ruta-abierta`): para desbloquearla, pon en sus elementos un
  `disponibleDesde` anterior (p. ej. el primer lunes) y deja `fechaLimite` como ritmo sugerido; los exámenes también
  pueden abrir antes de su día. Lo ya abierto aparece en «Plan del mes» con su botón. Valida cada semana con
  `validar_semana.ts <datos> <lunes> --profe` (solo marca error si `disponibleDesde` > `fechaLimite`). Nunca apliques
  esto a semanas del grupo: ahí el validador sigue exigiendo abrir en su semana y el examen en su día.
- Sus intentos quedan en `resultados/<id>/profe.json` y nunca cuentan en las vistas del grupo.
- Para retomar la ruta C1: `git revert` del commit «profe: elimina la ruta B1 → C1» en el repo de datos (vuelven
  `plan.json`, sus semanas y el generador `herramientas/profe-mes-1/`). El servidor vuelve a usar sus semanas sin
  cambios de código, y se valida con `validar_semana.ts <datos> <lunes> --profe`.
