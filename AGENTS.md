# DailyOS — Master Engineering & Agent Contract (`AGENTS.md`)

> **Shared Source of Truth**: This contract governs all development in `/Users/angeld/WebProyect` across **Antigravity** and **OpenCode**. Read this file alongside `/Users/angeld/WebProyect/DESIGN_SYSTEM.md` before modifying any module.

---

## 1. Tech Stack & Exact Commands

- **Frontend**: `React 19`, `TypeScript`, `Vite 8`, `@supabase/supabase-js`, `katex`, and `three` (for Dihedral 3D).
- **Production & Cloud Persistence**: Hosted on **Vercel** (`https://vlocsmentalhealth.vercel.app`) backed by **Supabase** (`AuthGate` + Postgres RLS `auth.uid() = user_id` on `user_documents` and all `rpg_*` tables) and Vercel serverless endpoints in `api/gamification/`.
- **Local Filesystem Bridge**: `server/fsBridge.ts` reads and writes real JSON/Markdown/`.ipynb` files in `/Users/angeld/DailyOS-Data/` (`DAILYOS_DATA_DIR`) during local dev/preview.
- **Exact Commands** (run from `/Users/angeld/WebProyect`):
  - `npm run dev` — Start Vite dev server with local `fsBridge` middleware.
  - `npm run typecheck` — Run `tsc --noEmit`.
  - `npm run build` — Run `tsc --noEmit && vite build` (required `exit 0` before closing any code task).
  - `npm run sync:learning` — Export `/Users/angeld/DailyOS-Data/learning/` static curriculum & lessons to `public/learning/` for Vercel deploys.

---

## 2. Folder Map & Ownership Boundaries

| Path | Ownership & Responsibility |
| :--- | :--- |
| `src/gamification/` | `Stats` RPG engine (`engine.ts`, `academicEngine.ts`, `physicalEngine.ts`, `knowledgeEngine.ts`, `mentalAgilityEngine.ts`, `zetamacEngine.ts`), `hudAnalytics.ts`, `HudVisuals.tsx`, `AcademicPanel`, `LiveGymLogger`, `ClubAndHomePanel`, `GamSkillTree`, `IoaiPanel`, `LibraryPanel`, `MentalAgilityPanel`, `SystemHub`, `planningBridge.ts`, `supabaseMapper.ts`, `useGamification.ts`. |
| `src/design-lab/` | Main app shell (`DesignLab.tsx`, collapsible Global Sidebar + Global Study Timer `Free \| IOAI \| Study`), Dashboard (full-height Hero `hero-hands.jpg`, `Right Now` with discrete sage Vacation pill, Agenda), Planning (`List \| Week \| Month \| Timeline`, sage/teal Vacations, amber exams, double-click task creation), Study (`Overview` 3 `.jpg` editorial cards + `Notes` strip, `Class` PAU + `Physics Lab` 65/35 + `Dihedral Studio` Lab 3D, `Olympiads` IOAI + custom tracks, `Notes` 3-state vault, `Independent` Electronics interactive course), Practice (`2×2` Hub: `Typing Lab`, `Zetamac` Zen, `Timed Practice`, `Whiteboard Lab`), and Personal (`2×2` Hub: `Habits`, multi-vault `Finances` `Overview \| Vaults \| Wishlist`, `Workouts`, `Projects`). |
| `src/learning/` | Declarative IOAI lesson Markdown, KaTeX, and `visuals.json` renderers (`src/learning/renderers/*`). |
| `src/lib/` & `src/components/` | Dual storage client (`api.ts`, `supabase.ts`, `defaultSeed.ts`), `GlobalTimerContext.tsx`, `AuthGate.tsx`, and shared UI primitives. |
| `api/gamification/` | Protected Vercel serverless endpoints (`chess-sync.ts`, `ioai-deliverable.ts`, `social-leak.ts`, `weekly-close.ts`). |
| `supabase/` | Idempotent SQL schemas and RLS policies (`schema.sql`, `gamification.sql`). Always re-run `gamification.sql` in Supabase SQL Editor after schema changes before deploying. |
| `server/` | Local dev/preview filesystem bridge (`fsBridge.ts`, `seed.ts`) targeting `/Users/angeld/DailyOS-Data/`. |
| `docs/specs/` | Closed module specifications (`<spec-id>-<slug>.md`), one spec per feature/branch. |
| **External IOAI Agent Boundary (NEVER OVERWRITE)** | `IOAI_PLAN.md`, `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md`, `/Users/angeld/DailyOS-Data/learning/lessons/`. Owned exclusively by the external IOAI Study Preparation Agent. |

---

## 3. Anti-Collision Rules (Antigravity + OpenCode)

1. **Strict Scope Discipline**: Never edit files outside the assigned module or active spec scope.
2. **Spec as Source of Truth**: If a spec exists in `docs/specs/*.md` for the active task, it is the single source of truth for behavior, schemas, and acceptance criteria.
3. **Zero Browser-Only State**: Never use `localStorage` or `sessionStorage` as a source of truth for user or business state; all user data must persist through Supabase (`user_documents` / `rpg_*`) and `/Users/angeld/DailyOS-Data/`. *Narrow UI-only exception (`docs/specs/04-global-redesign.md`)*: `localStorage` is permitted strictly and exclusively for theme (`dailyos_theme`: `light` / `dark`) and sidebar collapsed state (`dailyos_sidebar_collapsed`).
4. **Auth & Security Invariants**: Never expose secrets or `SUPABASE_SERVICE_ROLE_KEY` in client code (`src/`), and never bypass `AuthGate`, Postgres RLS (`auth.uid() = user_id`), or bearer/token validation in `api/gamification/*`.
5. **Language Policy**: All UI copy, code, SQL, and technical documentation must be **100% in English**. Conversations with Angel are in **Spanish**.
6. **Pre-Close Gate**: Always run `npm run typecheck` and `npm run build` (`exit 0`) before closing any implementation task.

---

## 4. Visual System (`DESIGN_SYSTEM.md`)

- **Dual Theme System (`Daylight Paper` + `Studio Mono`)**: Per `docs/specs/04-global-redesign.md`, supersedes the earlier Tactical Violet / `#000000` terminal styling across all modules:
  - **Light Mode — `Daylight Paper` (default `07:00–20:59`)**: Warm paper canvas (`#F6F5F0`), elevated `#FFFFFF` cards (shadow `0 1px 3px rgba(28,27,25,0.05)`, border `rgba(28,27,25,0.07)`), subtle surface `#EFECE6`, text `#1C1B19` / `#6B6860`, accent `#7C5CFC`.
  - **Dark Mode — `Studio Mono` (default `21:00–06:59`)**: Warm matte charcoal canvas (`#141413`, zero pure `#000000`), `#1D1D1B` cards (border `rgba(255,255,255,0.06)`), subtle surface `#262623`, text `#F2F0EB` / `#9A968E`, accent `#A78BFA`.
- **Geometry & Typography**: `16px–20px` card radii, editorial serif (`Instrument Serif`) for page titles, clean sans (`Inter`) for body/buttons/tabs, `font-variant-numeric: tabular-nums` only on numbers/clocks/grades (no blanket monospace on buttons/paragraphs), and progressive disclosure (forms/configs in modals, drawers, or popovers).
- **Zero Legacy Green & Zero Slop**: Zero legacy phosphor green (`#63c195`, `#111d18`, `#264a3b`), zero pure `#000000` dark canvas, zero heavy glows or decorative gradients, zero `01/`–`04/` prefixes, zero duplicate internal clock in `Stats` (use only the global shell timer/clock), and zero explanatory helper captions below panels.
- **`Stats` Standards**: `6` clean underline tabs (`Overview`, `Physical`, `Academic`, `IOAI`, `Library`, `Mental`), clean serif header, zero `01/`–`04/` numeric prefixes, no duplicate internal clock, and modals/drawers for editing and logging.

---

## 5. Non-Negotiable `Stats` Business Rules

1. **No Punitive XP/Level Loss**: Never subtract XP or level from the 5 real stats (`Academic`, `GAM & Strength`, `IOAI`, `Mental Agility`, `Library`) as punishment. Misses penalize only **14d Discipline**, **Quota Streak**, **Debtor** status, and dynamic gaming price.
2. **Honest Rest is Neutral**: Resting honestly yields **`0 cr`** (never rewarded as recovery).
3. **Weekly *Lethal Company* Quota & Exam Collateral**: Base weekly quota is **`180 cr`** (**50% reduction on full vacation weeks**; closes Sunday `23:59`, max **`15%`** rollover). Academic study credits are **`100%` frozen** and usable as exam collateral (Academic target **`9.0`**).
4. **Interrail Vault, Free Cap & Bidirectional Finances Sync**: Multi-vault `Personal → Finances` (`Overview | Vaults | Wishlist`) syncs bidirectionally with `Stats` starting at **`0 €`** (no legacy `65 €` default seed). Interrail Vault target is **`850 €`** with automatic overflow above the **`20 €`** free-balance cap (`freeCap`).
5. **Mental Agility Daily Cap**: Shared daily cap of **`+15 cr/day`** (`+5 cr` per discipline: Typing `>= 96%` accuracy, Zetamac `>= 60s` sprint, Chess telemetry via Chess.com / Lichess with automatic Lichess daily puzzle detection; blitz/bullet games = **`0 cr`** leisure).
