# SPEC 05 — `Study → Notes` (Ciclo de 3 estados estilo Notion) + `Olimpiadas propias`

## Objetivo
Migrar y rediseñar `Notes` dentro de `Study` con un ciclo de vida en 3 estados (`Pendientes`, `Terminadas`, `Archivadas`), soporte de brainstorming clasificado y sincronización automática con la ficha de cada asignatura, además de habilitar la creación de `Olimpiadas propias` junto a la `IOAI`.

## Reglas de seguridad y fronteras
- Rama Git dedicada: `feat/study-notes`.
- Persistencia real en Supabase (NUNCA `localStorage` como fuente de verdad).
- Heredar al 100% los tokens duales (`Daylight Paper` y `Studio Mono`) de `DESIGN_SYSTEM.md`.
- NO tocar lógica de `Stats`, endpoints de gamificación ni los archivos del Agente de IOAI (`IOAI_PLAN.md`, `DailyOS-Data/learning/`).
- Ejecutar `npm run typecheck && npm run build` antes de cerrar.

---

## 1. Arquitectura de `Study → Notes` (3 estados + captura rápida)
- Activar la pestaña **`Notes`** dentro de `Study` (entre `Olimpiadas` e `Independent`) y retirar la antigua tarjeta vacía de `Notes` en `Personal` (o redirigirla a `Study → Notes`).
- **Botones de captura superior derecha:** `+ Fast Note` (creación rápida directo a `Pendientes`), `+ Recurso` (enlace/PDF/material) y botón primario `+ Nueva Nota`.
- **Selector principal de 3 estados (ciclo de vida):**

### A. `Pendientes` (Inbox activo + Brainstorming)
- Reúne todas las notas sin clasificar o en elaboración (incluyendo las creadas desde `+ Nota rápida` en el `Dashboard`).
- Tarjetas limpias y escaneables con acción rápida inline: **`+ Asignar asignatura`** (selector de las 8 asignaturas de 2º Bach, `Olimpiadas`, `Independent` o `General`) y botón **`Marcar terminada ✓`**.
- **Modo / sección `Brainstorming`:** permite etiquetar ideas abiertas con la propiedad **`Tipo de idea`**:
  - `Tesis`
  - `Síntesis`
  - `Explicación`

### B. `Terminadas` (Lista / Tabla estilo Notion)
- Vista principal limpia estilo base de datos Notion con toggle **`Tabla | Sketch`** (la vista `Sketch` permite adjuntar o abrir un boceto/esquema visual rápido vinculado a la nota).
- **Filtros combinables en píldoras suaves:**
  - **Tipo de salida:** `Contenidos` | `Ideas` | `Recursos`
  - **Asignatura / Destino:** cualquiera de las 8 asignaturas de `Class`, `Olimpiadas` o `Independent`
  - **Carpeta / Tema** + búsqueda rápida en tiempo real.
- Columnas limpias (sin bordes duros): `Nombre`, `Tipo` (`Contenidos` / `Ideas` / `Recursos` + sub-tag de idea si aplica), `Asignatura`, `Fecha`, `Link/Recurso` y acción rápida `Archivar`.

### C. `Archivadas` (Lista Notion 100% pura)
- Vista de tabla compacta de alta densidad (solo filas con divisores finos, sin tarjetas ni bloques decorativos) para guardar trimestres o temas cerrados con opción `Restaurar` y filtros por asignatura/fecha.

## 2. Vínculo automático con cada asignatura (`Study → Class`)
- Toda nota o recurso (`Terminadas` o `Pendientes`) asignado a una asignatura concreta (ej. *Filosofía*, *Física*, *Historia de España*) debe aparecer automáticamente en la sub-pestaña **`Notas`** dentro de la ficha de esa asignatura en `Study → Class`, respetando los filtros de `Contenidos / Ideas / Recursos`.

## 3. Editor de Nota limpio
- Al abrir cualquier nota, abrir editor distraction-free (panel lateral ancho o vista dedicada con botón `← Notes`) que soporte:
  - Título, propiedades en cabecera limpia (`Estado`, `Asignatura`, `Tipo`, `Tipo de idea`, `Carpeta`, `Link`),
  - Markdown limpio + soporte **KaTeX** para fórmulas,
  - Pestaña o bloque opcional de **`Sketch`** (lienzo ligero para esquemas rápidos guardados con la nota).

## 4. Rediseño de `Study → Olimpiadas` + `Olimpiadas propias`
- Renombrar la pestaña `IOAI` de `Study` a **`Olimpiadas`** (sin modificar ni sobrescribir `IOAI_PLAN.md`, `DailyOS-Data/learning/CURRICULUM.md` ni las 81 lecciones del Agente externo de IOAI).
- **Barra superior limpia:**
  - Izquierda: selector con la píldora `IOAI` activa + botón discreto **`+`** (solo el símbolo `+`, sin el texto "Nueva olimpiada") para crear olimpiadas propias.
  - Derecha: sub-vistas minimalistas (`Ruta`, `Por Track`, `Repaso`, `Errores`) + icono de lupa desplegable para búsqueda.
- **Tarjeta protagonista `Siguiente lección`:** muestra track/código, título, barra de progreso global (`X / 81 completadas · Y listas`) y botón único `Continuar →`.
- **Bloques plegables limpios:** sustituir la lista larga de filas oscuras por acordeones aireados por módulo que destaquen primero las lecciones listas (`READY`) con punto de estado sutil y colapsen las futuras (`Outline`) en un pie discreto `Ver X próximas lecciones del bloque ▾`.
- **Creación de olimpiadas propias (`+`):** abre un modal ligero (nombre, color de acento, descripción y bloques/temas) que reutiliza esta misma interfaz limpia (`Ruta`, `Repaso`, `Errores`) y se guarda en Supabase separado del catálogo local de `IOAI`.


## Criterios de verificación
1. Crear una nota con `+ Fast Note` desde `Dashboard` o `Study`, verificar que cae en `Pendientes`, asignarle `Tipo de idea: Tesis` + asignatura `Filosofía` y pasarla a `Terminadas` (`Contenidos`).
2. Abrir `Study → Class → Filosofía → Notas` y comprobar que aparece sincronizada sin duplicados.
3. Archivar una nota y verificar que pasa a la lista compacta de `Archivadas` y puede restaurarse.
4. Crear una olimpiada propia con el botón `+` sin afectar a ninguna de las 81 lecciones de `IOAI`.
5. `npm run typecheck && npm run build` en verde.