# IOAI Prep — Plan (reescrito el 2026-12-06)

Fuente: lo acordado con Angel en la conversación del Agente de Preparación IOAI. Sustituye al resumen anterior, que mezclaba datos del curso y ya no vale.

## Qué es esto
Un currículo propio de **81 lecciones extensas** para prepararse para la IOAI, construido sobre el **syllabus oficial IOAI 2027** (`/Users/angeld/WebProyect/IOAI_Syllabus.pdf`) y los temas que enseña el curso de Angel. Del curso solo se usan los **temas**; se ignoran sus tareas, calendario, ranking y las lectures. Los exámenes del instituto también se ignoran: Angel se organiza solo.

- Mapa maestro: `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md`
- Formato oficial de lección (v1.0): `/Users/angeld/WebProyect/LESSON_FORMAT.md`
- Contrato de calidad de lecciones: `/Users/angeld/WebProyect/.agents/skills/lesson-authoring/SKILL.md`
- Lecciones futuras: `/Users/angeld/DailyOS-Data/learning/lessons/<ID>-<slug>/`

## Reparto de roles
- **Agente IOAI** (este): planifica y escribe las lecciones según `LESSON_FORMAT.md` (`outline.md`, `meta.json`, `lesson.md`, `visuals.json`, `exercises.ipynb`, `solutions.md`, `review.json`). Dueño de `learning/` y de este plan.
- **Agente Maestro**: diseño web, UX, plataforma, persistencia (`server/fsBridge.ts` + `learning/progress.json`), KaTeX, renderizadores de `visuals.json` (7 primitivas + `custom` excepcional) y UI de `#/learning`.
- Los 6 módulos antiguos de `#/learning` se reemplazan por completo por el catálogo de 81 lecciones / 10 tracks.

## Reglas de trabajo
- **Sin prisa**: cada lección es completa. Angel decide el ritmo.
- **No se empieza ninguna lección** hasta que el plan, el formato de lección y la plataforma estén cerrados. Las dos primeras lecciones pasan por visto bueno de Angel para fijar el estilo.
- **Profundidad por categoría del syllabus**: Theory/Both = derivaciones + código desde cero; Practice = cuándo y cómo usarlo, interpretar resultados.
- **Visual primero**, con datos marcados como *Illustrative* o con su fuente pública. Contenido 100 % en inglés.
- **Tono y ritmo pedagógico (actualizado 2026-12-10 tras feedback real de Angel)**: inglés técnico claro y directo (párrafos cortos, ejemplo concreto antes de la fórmula, sin muros de jerga) + **ciclos cortos intercalados** (`▶ Notebook Checkpoint` cada 5–8 min de lectura/visual) + **rampa gradual en `exercises.ipynb`** (celdas *Run & Observe* ejecutables → ejercicios guiados de 2–4 líneas con `assert` de autocomprobación → ejercicio integrador y plotting con datos precargados).
- **Interacción en web (punto medio regulado)**: lectura limpia estilo libro sin interrupciones constantes (máx. 1–2 bloques plegados opcionales de «predice antes de probar»), combinada con un cierre regulado: soluciones desbloqueables solo tras registrar intento, 5 preguntas de comprobación interactivas, caja de explicación en 3 frases guardada en disco y programación automática de repasos (1, 3, 7 y 14 días).
- **Mates intercaladas**: cada bloque entra justo antes de lo que lo usa.
- **Integridad**: no resolver, no dar pistas y no revisar código de tareas evaluables del curso (Core, Deep-ML, Advanced contest, competiciones largas). Los ejercicios son propios.
- **Cierre de tema**: rehacerlo sin ayuda, cronometrado, y explicarlo en 3 frases. Repasos a 1, 3, 7 y 14 días. Cuaderno de errores, una línea por fallo.
- **Nada de ética/seguridad**: no está en el syllabus.

## Orden de estudio (por dependencias)
1. Herramientas y primeras mates: B1 → A1 → B2 → A2 → A3 → B3 → B4 → B5 → A4 → B6 → B7 → B8 → B9
2. Cálculo: A5–A9
3. Probabilidad y estadística: A10–A13
4. ML clásico: C1–C17 (con A14 antes de C9)
5. Deep learning: D1–D8
6. Visión y lenguaje: E1–E4, F1–F6, E5–E7, F7–F11
7. Avanzado, audio y RL: G1–G3, J1–J2, I1–I7
8. Concurso: H1–H3 en paralelo desde ML clásico

## Hitos de referencia (no son plazos)
- 13–14 feb 2027: Etapa 1 de la Olimpiada Española de IA (formato por confirmar).
- Hacia el 1–4 jun: PAU.
- 21 jun – 4 jul: llegada y registro en Singapur. 4–10 jul 2027: IOAI.
- Elegibilidad y selección de España: según las reglas de 2026; confirmar las de 2027 con IOAI Spain (ioai.spain@harbour.space).

## Recursos de entrenamiento verificados
- **AICC — AI Community Contest** (`https://aicc-official.org/`, verificado 2026-12-08): plataforma creada por ex-participantes/ganadores de la IOAI con roadmap alineado al syllabus, banco de problemas de estilo olimpiada en Kaggle, rondas mensuales cronometradas (incluyendo simulacros tipo 6 h) y write-ups/soluciones de la comunidad. **Uso planificado**: práctica y simulacros reales en cuanto entres en Track `C` (ML clásico), Track `D` y Track `H` (`H3`).

## Estado
- [x] Mapa de currículo aprobado y ampliado con la auditoría del syllabus (81 lecciones, 10 tracks)
- [x] Contrato de calidad de lecciones armonizado con el Maestro (`SKILL.md`)
- [x] Formato oficial cerrado (`LESSON_FORMAT.md` v1.0) y reparto de roles definido
- [x] KaTeX + cargador dinámico + renderizadores de `visuals.json` + persistencia de progreso (Maestro — Misión #004 Parte 1 `PASS`)
- [x] Reemplazar los 6 módulos antiguos de `#/learning` por el catálogo de 81 lecciones / 10 tracks (Maestro — Misión #004 Parte 1 `PASS`)
- [x] Esquemas (`outline.md`) de `B1` y `A1` aprobados y lecciones completas `B1`, `A1` y `B2` publicadas (`status: "ready"`) en `~/DailyOS-Data/learning/lessons/`
- [ ] Siguiente bloque cuando Angel termine o pida avanzar: `A2` (Vectores), `A3` (Matrices I) y `B3` (NumPy I)

## Diario
- 2026-12-06: plan cerrado en lo esencial; 81 lecciones; reglas acordadas.
- 2026-12-06 (actualización): revisado y verificado `LESSON_FORMAT.md` v1.0 y `SKILL.md` armonizada; todo encaja con `CURRICULUM.md` y `IOAI_PLAN.md`. En espera de que el Agente Maestro monte KaTeX, cargador dinámico y UI final antes de empezar con `B1`.
- 2026-12-06 (plataforma lista): el Agente Maestro completó KaTeX, cargador dinámico, 7 renderizadores de `visuals.json`, catálogo de 81 lecciones, cierre regulado y repaso espaciado (`PASS`). `learning/lessons/` limpio y listo para el `outline.md` de `B1`.
- 2026-12-07: redactados `B1-workflow-notebooks/outline.md` y `A1-functions-graphs-slope/outline.md`, aprobados por Angel; publicadas y validadas las 3 primeras lecciones completas (`B1`, `A1`, `B2`) con `status: "ready"`, 9 visuales nativos, 3 notebooks `nbformat: 4` en blanco, soluciones completas y 21 tarjetas de repaso espaciado.
- 2026-12-08: verificado `aicc-official.org` (AI Community Contest, de ex-participantes/ganadores IOAI) y registrado en recursos de entrenamiento para Track C/D/H. Transcrita y analizada al 100 % la Clase 1 de Nikoloz Gegenava (138.4 min) en `~/DailyOS-Data/learning/notes/class1-nikoloz-gegenava-notes.md`; confirmada cobertura 100 % en `CURRICULUM.md` + 5 refuerzos tácticos anotados para `C4`, `C5`, `C8`, `C9`, `D6`/`D7` y `H2`/`H3`.
- 2026-12-10: tras probar `B1`, `A1` y `B2`, Angel reportó que eran demasiado teóricas y costaba aterrizar la práctica. Actualizado `SKILL.md` al formato **ciclos cortos intercalados + rampa gradual con tests `assert` en el notebook** (sin romper `LESSON_FORMAT.md`) y reescritas `B1`, `A1` y `B2`.
