# DailyOS — Master Engineering & Agent Contract (`AGENTS.md`)

> **Shared Source of Truth**: This contract governs all development in `/Users/angeld/WebProyect` across **Antigravity** and **OpenCode**. Read this file alongside `/Users/angeld/WebProyect/DESIGN_SYSTEM.md` before modifying any module.

---

## 1. Tech Stack & Exact Commands

- **Frontend**: `React 19`, `TypeScript`, `Vite 8`, `@supabase/supabase-js`, `katex` (plus `chess.js`, `stockfish.js` single-threaded WASM under `public/stockfish/`, and `three` for Dihedral 3D).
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
| `src/design-lab/` | Main app shell (`DesignLab.tsx`, `TopbarTimerWidget.tsx`), Home, Planning (`BentoWidgets.tsx`, `WeeklyTimeline.tsx` — Tasks/Calendar/Timetable), Personal (`Notes`, `Habits`, `Finances`, `Workouts`, `ProjectsBentoView.tsx`), Practice (`typing/`, `ZetamacPractice.tsx`, `chess/` Chess Dojo, `TimedPracticeView.tsx`, `WhiteboardLab.tsx`), and Study Hub (`LessonReaderView.tsx`, `StudyHubViews.tsx`, `pau/` PAU Exercises, `physics-lab/` Physics Lab, `dihedral/` Dihedral Lab). |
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
3. **Zero Browser-Only State**: Never use `localStorage` or `sessionStorage` as a source of truth; all user state must persist through Supabase (`user_documents` / `rpg_*`) and `/Users/angeld/DailyOS-Data/`.
4. **Auth & Security Invariants**: Never expose secrets or `SUPABASE_SERVICE_ROLE_KEY` in client code (`src/`), and never bypass `AuthGate`, Postgres RLS (`auth.uid() = user_id`), or bearer/token validation in `api/gamification/*`.
5. **Language Policy**: All UI copy, code, SQL, and technical documentation must be **100% in English**. Conversations with Angel are in **Spanish**.
6. **Pre-Close Gate**: Always run `npm run typecheck` and `npm run build` (`exit 0`) before closing any implementation task.

---

## 4. Visual System (`DESIGN_SYSTEM.md`)

- **Tactical Violet over Obsidian**: Active system across all modules is **Tactical Violet** (`#A855F7` / `#C084FC` / `#8B5CF6` / `#a78bfa`) over Obsidian / pure black (`#000000` / `#0A0A0E` / `#0a0c0b`), paired with `1px` structural hairlines and `2px`/`1px` architectural radii.
- **Zero Legacy Green & Zero Slop**: Zero legacy phosphor green (`#63c195`, `#111d18`, `#264a3b`), zero `box-shadow`, zero `drop-shadow`, zero decorative gradients, and zero explanatory helper captions below panels.
- **`Stats` HUD Standards**:
  - **`A1 — MONOLITH`**: 3-band Bento Grid aesthetic with clean serif header, zero `01/`..`04/` numeric prefixes, and no duplicate internal clock (use only the global `.dlab-topbar` clock).
  - **`2 — HOLO WIREFRAME`**: Used for `Stats` modals (`QuickCheckinModal`, `ShopModal`, `EventStatusModal`) and `AnatomicalScannerSvg`.

---

## 5. Non-Negotiable `Stats` Business Rules

1. **No Punitive XP/Level Loss**: Never subtract XP or level from the 5 real stats (`Academic`, `GAM & Strength`, `IOAI`, `Mental Agility`, `Library`) as punishment. Misses penalize only **14d Discipline**, **Quota Streak**, **Debtor** status, and dynamic gaming price.
2. **Honest Rest is Neutral**: Resting honestly yields **`0 cr`** (never rewarded as recovery).
3. **Weekly *Lethal Company* Quota & Exam Collateral**: Base weekly quota is **`180 cr`** (closes Sunday `23:59`, max **`15%`** rollover). Academic study credits are **`100%` frozen** and usable as exam collateral (Academic target **`9.0`**).
4. **Interrail Vault & Free Cap**: Interrail Vault target is **`850 €`** with automatic overflow above the **`20 €`** free-balance cap (`freeCap`).
5. **Mental Agility Daily Cap**: Shared daily cap of **`+15 cr/day`** (`+5 cr` per discipline: Typing `>= 96%` accuracy, Zetamac `>= 60s` sprint, Chess Dojo/training; blitz/bullet games = **`0 cr`** leisure).
