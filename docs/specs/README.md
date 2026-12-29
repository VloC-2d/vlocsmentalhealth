# DailyOS Module Specifications (`docs/specs/`)

> **Spec-First Workflow**: Every new module, major refactor, or cross-cutting feature in DailyOS must be specified and closed here before implementation begins.

---

## Current Specs Index

| Spec | Title | Scope |
| :--- | :--- | :--- |
| [`04-global-redesign.md`](file:///Users/angeld/WebProyect/docs/specs/04-global-redesign.md) | Global Redesign (`Daylight Paper` + `Studio Mono`) | Dual-theme visual system (`#F6F5F0` light / `#141413` dark), `Instrument Serif` + `Inter`, progressive disclosure, collapsible Global Sidebar, Global Study Timer, and UI-only `localStorage` exception (`dailyos_theme`, `dailyos_sidebar_collapsed`). |
| [`05-study-notes.md`](file:///Users/angeld/WebProyect/docs/specs/05-study-notes.md) | `Study → Notes` & Custom Olympiads | 3-state Notion-style vault (`Pending` / `Completed` / `Archived`), quick capture & brainstorming idea tags, subject syncing, and custom Olympiad tracks alongside IOAI. |
| [`06-electronics-duolingo.md`](file:///Users/angeld/WebProyect/docs/specs/06-electronics-duolingo.md) | `Study → Independent → Electronics` | Linear 3-World interactive course (*Theory → Bench*), visual KaTeX theory with clickable glossary popover, live SVG current widgets, micro-challenges, `My Box` inventory, and bench build sheets. |

---

## Workflow Rules (Antigravity & OpenCode)

1. **Create & Close the Spec First**:
   - File naming: `docs/specs/<spec-id>-<slug>.md` (e.g., `docs/specs/04-next-module.md`).
   - A spec must define: scope & goal, exact data/SQL/FS schema changes, UI/UX behavior against `DESIGN_SYSTEM.md`, business invariants against `AGENTS.md`, allowed file paths, and explicit QA acceptance criteria.
   - Once reviewed and closed, the spec file becomes the **single source of truth** for the task—agents must not invent undocumented scope mid-implementation.

2. **One Feature = One Dedicated Git Branch**:
   - Implement each closed spec on its own dedicated Git branch (e.g., `feat/<spec-id>-<slug>`).
   - Keep edits strictly within the file boundaries declared in the spec and `AGENTS.md` so Antigravity and OpenCode can work cleanly without merge or file collisions.

3. **Verification & Closeout**:
   - Before merging or marking a spec complete:
     - Run `npm run typecheck` and `npm run build` (`exit 0`).
     - Pass independent `dailyos-qa-auditor` checks (`DESIGN_SYSTEM.md` + `AGENTS.md` compliance).
     - Record completion in `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md` and `/Users/angeld/DailyOS-Data/_control/MISSION_LOG.md`.
