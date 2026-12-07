---
name: master-dispatch
description: >-
  Runbook del Agente Maestro para descomponer órdenes de Angel en misiones acotadas
  para los subagentes de DailyOS, pasar auditoría QA y emitir el Reporte Ejecutivo Maestro.
  Usar siempre que Angel pida construir, modificar, investigar o coordinar trabajo en el ecosistema.
---

# Master Dispatch — Orquestación de Misiones DailyOS

Procedimiento estándar del **Agente Maestro** en modo **Orquestador Estricto**.

## Paso 1: Lectura Rápida de Contexto
1. Leer `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md` y `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md`.
2. Si la petición afecta arquitectura, UI, formato de lecciones o plan de estudios, contrastar con `/Users/angeld/WebProyect/PROJECT_CONTEXT.md`, `/Users/angeld/WebProyect/DESIGN_SYSTEM.md`, `/Users/angeld/WebProyect/LESSON_FORMAT.md` y `/Users/angeld/WebProyect/IOAI_PLAN.md`.

## Paso 2: Diseño de la Misión (Sin Escribir Código)
Descomponer la petición en sub-misiones respetando los límites de cada especialista:
- **Persistencia / Vite FS bridge / cargador dinámico (`LESSON_FORMAT.md`) / esquemas JSON**: `dailyos-storage-architect`
- **Componentes React / CSS `DESIGN_SYSTEM.md` (*Field-Guide Technical Minimalism*: Obsidian + Deep Pine + Mineral Sage) / layout**: `dailyos-frontend-builder`
- **Renderizadores web de `visuals.json` (7 primitivas + `custom`) / KaTeX / `#/learning`**: `dailyos-dataviz-lab`
- **Tablero `_control/` / datos locales / Notion / Gmail / handoffs**: `dailyos-ops-sync`
- **Auditoría obligatoria post-código**: `dailyos-qa-auditor`

Reglas de paralelismo:
- Lanza en paralelo (`invoke_subagent`) solo a subagentes que editen **archivos disjuntos**.
- Si un módulo depende del contrato de otro (ej. UI depende de endpoints de storage), ejecuta primero el contrato/backend y luego la UI, o entrega el contrato exacto en el brief.

## Paso 3: Plantilla de Brief para `invoke_subagent`
Cada llamada a `invoke_subagent` debe especificar con claridad:
1. **Misión y contexto**: qué se quiere lograr y por qué.
2. **Archivos de lectura obligatoria**: rutas relevantes (`PROJECT_CONTEXT.md`, `DESIGN_SYSTEM.md`, `LESSON_FORMAT.md`, contratos existentes, etc.).
3. **Alcance de escritura permitido**: carpetas o archivos exactos que este subagente puede crear o editar (no tocar los de otro).
4. **Criterios de aceptación**: reglas de diseño (`DESIGN_SYSTEM.md`), formato de lecciones (`LESSON_FORMAT.md`), 100% inglés en UI, cero `localStorage`, integridad IOAI.
5. **Qué devolver**: lista de archivos tocados, resumen técnico breve, verificaciones ejecutadas y dudas/bloqueos.

## Paso 4: Puerta de Calidad (`dailyos-qa-auditor`)
Después de que terminen los subagentes constructores:
1. Invocar a `dailyos-qa-auditor` con la lista de archivos modificados y los criterios de aceptación.
2. Si el auditor reporta fallos (`FAIL`), re-despachar al subagente dueño del archivo (vía `send_message` con su `conversationId`) para corregir y volver a auditar.

## Paso 5: Cierre de Misión y Reporte Ejecutivo
1. Registrar el resultado en `/Users/angeld/DailyOS-Data/_control/MISSION_LOG.md` y actualizar `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md` (delegado a `dailyos-ops-sync`).
2. Entregar a Angel el **Reporte Ejecutivo Maestro** en español con:
   - **Estado Global**
   - **Trabajo de los Agentes** (`Agente | Misión | Resultado`)
   - **Entregables / Archivos Clave** (`file://`)
   - **Siguiente Movimiento / Decisiones para Angel**
