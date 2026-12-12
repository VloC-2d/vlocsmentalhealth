---
name: lesson-authoring
description: >-
  Contrato de calidad y procedimiento para crear lecciones extensas de Math-for-ML / ML / DL / CV / NLP / RL
  (preparación IOAI) en DailyOS. Usar al escribir, delegar o auditar cualquier lección en
  /Users/angeld/DailyOS-Data/learning/. Define estructura, profundidad según Theory/Practice/Both,
  visuales, notebook, soluciones, repaso espaciado e integridad IOAI.
---

# Lesson Authoring — DailyOS

Todo el contenido de la lección va **100 % en inglés**. Con Angel se habla en español.
Tono del contenido: **profesor práctico y claro en inglés técnico sencillo** — párrafos cortos (máx. 3–4 líneas), cero muros de jerga académica sin explicar, siempre ejemplo concreto con números o 4 líneas de código *antes* de la definición formal.
Ritmo pedagógico (**ciclos cortos intercalados + rampa gradual**):
- **Prohibido acumular 50 min de teoría antes de programar**: desde `## 1. Motivation` se indica abrir `exercises.ipynb` en paralelo y se insertan puntos explícitos **`> **▶ Notebook Checkpoint N (...) — Title**`** dentro de las secciones `2`, `3`, `4` y `5` (ciclos de 5–8 min de lectura/visual → correr o completar 1 celda del notebook → siguiente bloque). Este formato (`> **▶ Notebook Checkpoint N (...) — Title**`) es un bloque nativo oficialmente soportado que el lector monocromo renderiza como tarjeta de checkpoint con botón inline de descarga `.ipynb`.
- **Rampa gradual en `exercises.ipynb`**: (1) celdas *Run & Observe* ya ejecutables para experimentar y ver el concepto en vivo (nunca soluciones de ejercicios), (2) ejercicios guiados cortos (2–4 líneas con pasos `# Step 1 / # Step 2` y ejemplos exactos de entrada/salida), (3) celdas de comprobación automática con `assert` que imprimen `PASS` tras cada ejercicio de código, y (4) ejercicios integradores y de `matplotlib`/`plotly` con los datos de partida ya cargados.
Interacción en web: **punto medio regulado** — lectura limpia sin popups intrusivos (máx. 1–2 bloques opcionales de *Pause & Predict*, siguiendo la regla fija: **el ejercicio / pregunta / fragmento de código DEBE quedar siempre visible** encima del desplegable usando `> [!PREDICT]` seguido inmediatamente de `<details><summary>Reveal Answer</summary>...</details>`, y **SOLO la respuesta va dentro de `<details>`** — nunca ocultes el enunciado dentro de `<details>`), más cierre regulado al final (soluciones tras registrar intento, 5 preguntas interactivas de comprobación, caja de «explain in 3 sentences» persistida en disco y programación automática de repasos a 1/3/7/14 días).
Reparto de roles: el **Agente IOAI** escribe el contenido de las lecciones (`outline.md`, `meta.json`, `lesson.md`, `visuals.json`, `exercises.ipynb`, `solutions.md`, `review.json`); el **Agente Maestro** y sus subagentes llevan diseño web, plataforma, persistencia (`dailyos-storage-architect`), renderizadores KaTeX/visuales (`dailyos-dataviz-lab`), UI de `#/learning` (`dailyos-frontend-builder`) y auditoría (`dailyos-qa-auditor`). Contrato oficial cerrado en [`LESSON_FORMAT.md`](/Users/angeld/WebProyect/LESSON_FORMAT.md).

## 0. Antes de escribir
1. Leer `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md` (mapa maestro: ID, categoría y fuente de cada lección) y `/Users/angeld/WebProyect/IOAI_PLAN.md`.
2. Mirar la categoría de la lección (**T/P/B/M/H**) y ajustar la profundidad (sección 2).
3. Confirmar prerrequisitos según el orden de estudio. No repetir álgebra (Angel la domina).
4. Elegir un contexto/dataset **distinto** al de lecciones anteriores. Etiquetarlo *Illustrative* o citar la fuente pública.

## 1. Contrato de calidad (una lección no está terminada sin TODO esto)
| # | Elemento | Criterio de aceptación |
|---|---|---|
| 1 | Motivation | Problema real + dónde aparece en IOAI |
| 2 | Visual intuition first | ≥ 2 visuales en ejes etiquetados antes de la fórmula formal |
| 3 | Theory | Definiciones y razonamiento según la profundidad de la sección 2 |
| 4 | Worked examples | ≥ 2 con números pequeños hechos a mano |
| 5 | Code | From-scratch (NumPy/Python) cuando la categoría sea T/B; después, la librería |
| 6 | Plotting tasks | `matplotlib` y `plotly` donde aplique |
| 7 | Exercise notebook | `.ipynb` compatible con Colab con **rampa gradual**: celdas *Run & Observe* (sin soluciones), ejercicios genuinamente en blanco con guía paso a paso + ejemplos entrada/salida y celdas de test `assert` que imprimen `PASS` |
| 8 | Full solutions | Mates + código + salida esperada, tras *reveal-after-attempt* |
| 9 | Common mistakes | Errores típicos y trampas de concurso |
| 10 | Check | 5 preguntas + «explain it in 3 sentences» |
| 11 | Spaced review | ≥ 6 tarjetas para repasos a 1, 3, 7 y 14 días, con ejercicios variados |

Tamaño orientativo: 45–90 min de lectura/visuales + 2–4 h de práctica. Nada de resúmenes ni «para salir del paso».

## 2. Profundidad según categoría del syllabus
| Cat | Peso de la lección |
|---|---|
| **T / B** | Derivaciones completas, casos límite, el *porqué*, implementación desde cero |
| **P** | Cuándo usarlo, cómo llamarlo, parámetros, interpretar salidas, fallos típicos y comportamiento visual. Sigue siendo una lección larga y completa |
| **M** | Solo las mates que usan los temas posteriores, con intuición visual |
| **H** | Práctica cronometrada, plantillas y hábitos de concurso |

## 3. Estructura oficial cerrada (`LESSON_FORMAT.md`)
Especificación vinculante completa en [`/Users/angeld/WebProyect/LESSON_FORMAT.md`](/Users/angeld/WebProyect/LESSON_FORMAT.md) (v1.0):

`learning/lessons/<ID>-<slug>/` →
- `outline.md`: guión previo de diseño (*obligatorio antes de redactar `B1` y `A1` o si cambia el estilo; opcional después*).
- `meta.json` (`schemaVersion: 1`): `id`, `slug`, `title`, `track`, `trackTitle`, `studyOrder` (`1..81`), `category`, `source`, `status` (`outline|draft|ready`), `prerequisites`, `estimatedReadingMinutes`, `estimatedPracticeMinutes`, `datasets` (`Illustrative | Public` + `sourceUrl`), `objectives`, `syllabusTags`, `hasNotebook`, `visualIds`.
- `lesson.md`: las 7 secciones obligatorias (`1. Motivation` → `2. Visual Intuition` → `3. Theory` → `4. Worked Examples` → `5. Code & Plotting` → `6. Common Mistakes & Contest Traps` → `7. Mastery Check`), KaTeX (`$...$` / `$$...$$`), directivas `::visual[<id>]` (≥ 2 antes de `Theory`), callouts (`[!INTUITION]`, `[!DEFINITION]`, `[!MISTAKE]`, `[!IOAI]`, `[!PREDICT]`), regla fija de **Pause & Predict** (`> [!PREDICT]` visible encima + `<details><summary>Reveal Answer</summary>` solo con la respuesta), checkpoints nativos `> **▶ Notebook Checkpoint N (...) — Title**` (con botón inline `.ipynb`) y bloque `:::check` + `Explain it in 3 sentences`.
- `visuals.json` (`schemaVersion: 1`): esquema declarativo con 7 tipos soportados (`coordinate-plot`, `vector-space`, `distribution`, `heatmap-matrix`, `loss-landscape`, `diagram-flow` y `custom` excepcional con aviso en `HANDOFF_INBOX.md` para `dailyos-dataviz-lab`).
- `exercises.ipynb`: `nbformat: 4` compatible con Colab, celdas de ejercicio **genuinamente en blanco** (`matplotlib` + `plotly` donde aplique).
- `solutions.md`: soluciones `## Exercise 1`, `## Exercise 2`... ocultas tras *reveal-after-attempt*.
- `review.json` (`schemaVersion: 1`): `intervalsDays: [1, 3, 7, 14]`, `explainInThreeSentencesPrompt` y ≥ 6 tarjetas variadas (`conceptual|calculation|code-trace|plot-reading|trap`).

**Nota de arranque**: el formato ya está cerrado en `LESSON_FORMAT.md`; en cuanto la plataforma tenga KaTeX, el cargador dinámico y el reemplazo de los 6 módulos demo (y Angel apruebe los `outline.md` de `B1` y `A1`), se redactan las lecciones.

## 4. Integridad IOAI (innegociable)
- Prohibido usar, reproducir o resolver enunciados de tareas evaluables del curso (Core, Deep-ML, Advanced contest, competiciones largas).
- Los ejercicios son **propios**. Sí se enseñan los mismos *conceptos* que cubre el curso.
- Las tareas pasadas oficiales de la IOAI se pueden estudiar como material de entrenamiento.
- Solo lo que está en el syllabus oficial o lo marcado en `CURRICULUM.md` como fuente `C`/`M`.

## 5. Procedimiento
1. Esquema de la lección → visto bueno de Angel (obligatorio en las dos primeras; después, solo si cambia el estilo).
2. Autoría de contenido, notebook y soluciones.
3. Si hace falta un componente de UI nuevo → petición al Agente Maestro (`dailyos-frontend-builder`).
4. Auditoría con `dailyos-qa-auditor` contra la tabla de la sección 1. Si hay `FAIL`, se corrige y se vuelve a auditar.
5. Registro del avance (`dailyos-ops-sync`).

## 6. Qué devuelve el autor
Lista de archivos creados, qué elementos 1–11 cubre cada uno, datasets usados con su etiqueta y dudas abiertas.
