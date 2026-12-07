---
name: dailyos-status
description: >-
  Procedimiento de diagnóstico rápido para generar una radiografía ejecutiva del
  ecosistema DailyOS (estado de _control/, PROJECT_CONTEXT.md, IOAI_PLAN.md,
  handoffs pendientes y estado de build/git de WebProyect).
---

# DailyOS Status — Radiografía Ejecutiva Instantánea

Usa esta skill cuando Angel pregunte cómo va todo, qué está pendiente, qué dejaron los otros agentes o cuál es el estado actual del proyecto.

## Pasos
1. Leer en paralelo:
   - `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md`
   - `/Users/angeld/DailyOS-Data/_control/AGENT_ROSTER.md`
   - `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md`
   - Últimas entradas de `/Users/angeld/DailyOS-Data/_control/MISSION_LOG.md`
2. Delegar a `dailyos-qa-auditor` (o `dailyos-ops-sync`) si hace falta verificar el estado vivo de compilación (`npm run typecheck`) o archivos nuevos en `/Users/angeld/DailyOS-Data/learning/`.
3. Contrastar novedades en `HANDOFF_INBOX.md` con `/Users/angeld/WebProyect/PROJECT_CONTEXT.md`, `/Users/angeld/WebProyect/LESSON_FORMAT.md` y `/Users/angeld/WebProyect/IOAI_PLAN.md`.
4. Responder a Angel en español con el **Reporte Ejecutivo Maestro** resumiendo:
   - Estado de Fase 1 / Fase 2 y progreso por módulo.
   - Novedades o bloqueos reportados por el *Agente de Preparación IOAI* (único agente externo independiente).
   - Próxima acción recomendada para aprobar.
