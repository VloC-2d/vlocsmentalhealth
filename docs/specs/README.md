# DailyOS Module Specifications (`docs/specs/`)

> **Spec-First Workflow**: Every new module, major refactor, or cross-cutting feature in DailyOS must be specified and closed here before implementation begins.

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
