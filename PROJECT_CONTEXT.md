# Angel's Personal Daily Hub & ML Learning Lab — Project Context

> **Living Document**: This file defines the product vision, workspace architecture, IOAI curriculum workflow, and roadmap for DailyOS. For engineering commands, folder ownership boundaries, anti-collision rules, and `Stats` RPG business invariants, see [`/Users/angeld/WebProyect/AGENTS.md`](file:///Users/angeld/WebProyect/AGENTS.md) and [`/Users/angeld/WebProyect/docs/specs/`](file:///Users/angeld/WebProyect/docs/specs/README.md).

---

## 1. Vision ("The Website of My Life")

A **dual-persisted personal Life / Work OS** running both locally on Angel's Mac (`/Users/angeld/DailyOS-Data/` via `server/fsBridge.ts`) and in production on **Vercel** (`https://vlocsmentalhealth.vercel.app`) backed by **Supabase** (`AuthGate` + Postgres RLS).

Previously, Angel's daily workflow was fragmented across separate tools (Notion for organization, typing practice sites, study platforms, standalone notes, physical training logs). DailyOS unifies organization, deep academic study, deliberate practice, and RPG-driven personal telemetry into a single, fast web application.

- **Language Policy**:
  - **Website UI, code, SQL, documentation & learning content**: 100% English.
  - **Chat / collaboration with Angel**: Spanish.
- **Core Workspace Architecture** (`src/design-lab/DesignLab.tsx` + `src/gamification/`):
  - **`Dashboard`**: Full-height Hero (`hero-hands.jpg`), `Right Now` (with discrete sage Vacation pill, never hijacked by vacation), Agenda (hides only timetable slots on vacation), collapsible Global Sidebar, and Global Study Timer (`Free | IOAI | Study`).
  - **`Planning`**: `List | Week | Month | Timeline`, sage/teal Vacations (amber only for exams), double-click task creation across Month/Week/Timeline, re-click nav reset, 2º Bachillerato `Timetable` (`schedule.json`), automatic exam slotting (`findScheduleSlotForExam`), and bidirectional sync with `Stats → Academic`.
  - **`Study`**:
    - `Overview`: 3 `.jpg` editorial cards + `Notes` strip.
    - `Class`: Subject notes (`personal/subject-notes.json`) across all 8 2º Bachillerato subjects, `PAU Exercises` (`PauExercisesPanel.tsx`, `study/pau-exercises.json`, KaTeX + collapsed rubric/solution + idempotent frozen credit sync), **`Physics Lab`** (`PhysicsLabView.tsx`, 65/35 layout, 60fps HiDPI Canvas for Blocks 1 & 2), and **`Dihedral Studio`** (`DihedralLabView.tsx`, 2D CAD + synchronized Three.js 3D viewer, `study/dihedral-scenes.json`).
    - `Olympiads`: IOAI 10-track / 81-lesson dynamic reader (`LessonReaderView.tsx` powered by `CURRICULUM.md`, KaTeX, declarative `visuals.json`, Colab `.ipynb` downloads, *reveal-after-attempt* solutions, Mastery Check, 3-sentence reflection, and spaced review; synced to `public/learning/` via `npm run sync:learning`) + custom Olympiad tracks.
    - `Notes`: 3-state Notion-style vault (`Pending` / `Completed` / `Archived`, quick capture, brainstorming tags, subject sync).
    - `Independent`: Electronics interactive course (*Theory → Bench* linear 3-World map, KaTeX theory with clickable glossary popover, live SVG current widgets, micro-challenges, `My Box` inventory).
  - **`Practice`** (`2×2` Hub with 4 `.jpg` editorial cards):
    - `Typing Lab` (`practice/typing.json`, `>= 96%` accuracy grants `+5 cr/day`), `Zetamac` Zen mode (`ZetamacPractice.tsx`, `>= 60s` sprint grants `+5 cr/day`), `Timed Practice` (`TimedPracticeView.tsx`), and `Whiteboard Lab` (`WhiteboardLab.tsx`). Chess is **telemetry-only** via `Chess.com` / `Lichess` (with automatic Lichess daily puzzle detection) synced in `Stats → Mental`.
  - **`Personal`** (`2×2` Hub with 4 `.jpg` editorial cards):
    - `Habits` (glow + today contrast fix), multi-vault `Finances` (`Overview | Vaults | Wishlist`, synced bidirectionally with `Stats` starting at **`0 €`**), `Workouts` (modals), and `Projects` (Linear facelift, `personal/projects.json`).
  - **`Stats`** (`src/gamification/`):
    - `6` clean underline tabs (`Overview`, `Physical`, `Academic`, `IOAI`, `Library`, `Mental`), `5` real stats (`Academic`, `GAM & Strength`, `IOAI`, `Mental Agility`, `Library`), weekly quota (`180 cr` base, **50% reduction on full vacation weeks**), bidirectional finances sync starting at **`0 €`** (`850 €` Interrail Vault target + `20 €` free cap), `QuickCheckinModal`, `ShopModal`, `EventStatusModal`, and dedicated sub-panels (`AcademicPanel`, `LiveGymLogger`, `ClubAndHomePanel`, `GamSkillTree`, `IoaiPanel`, `LibraryPanel`, `MentalAgilityPanel`).
  - **Persistent Global Study Timer (`GlobalTimerContext` + `TopbarTimerWidget`)**: Wall-clock anchored (`Date.now()` + `visibilitychange`) countdown/stopwatch timer (`Free | IOAI | Study`), always accessible in the shell and unified across `Timed Practice` and `LiveGymLogger`.

---

## 2. Core Principles & Non-Negotiables

### 2.1 Deep Theory + Heavy Visual Intuition (No Superficial Summaries)
- Deliver **thorough, deep theoretical understanding**—never brief or watered-down summaries.
- **Golden Rule**: Every theoretical concept must be heavily paired with **visual intuition** (interactive coordinate graphs, plotted observations, geometric/visual breakdowns). Avoid dry walls of text or bare abstract functions like `f(x) = x^2` without grounded context.

### 2.2 Dual Graphing Goal: Web Visuals + Learning Python Plotting (`matplotlib` & `plotly`)
- **On the Website**: High-contrast, interactive web charts on clearly labeled coordinate axes to build geometric and statistical intuition (rendered with web-native SVG/Canvas/Three.js visualizations—not limited to or forced to use Plotly for the site UI).
- **In Python Exercises**: Actively teach `matplotlib` (`matplotlib.pyplot`) and `plotly` so Angel learns how to plot real data, functions, loss curves, and model behavior himself in Python code.

### 2.3 File-Driven Curriculum (Compatible with External Study Agent)
- An independent external AI agent (*IOAI Study Preparation Agent*) manages Angel's study plan and authors lessons.
- The `Study → IOAI` module **loads lessons dynamically from clean, predictable files on disk** (`/Users/angeld/DailyOS-Data/learning/` locally via `server/fsBridge.ts` and exported to `public/learning/` via `npm run sync:learning` for Vercel builds). Dropping a new lesson folder onto disk and syncing makes it appear seamlessly without rewriting UI code.

### 2.4 Dual Real Persistence (Supabase Cloud + Mac Local Files, Zero `localStorage`)
- Everything—notes, tasks, habits, calendar, finances, workouts, projects, study progress, PAU exercises, dihedral scenes, and RPG gamification state—persists through real backend storage:
  - **Cloud (Vercel Production)**: **Supabase** (`AuthGate` authentication + Postgres RLS `auth.uid() = user_id` across `user_documents` and `rpg_*` tables) plus protected Vercel serverless endpoints in `api/gamification/`.
  - **Local (Mac Dev/Preview)**: `server/fsBridge.ts` reading/writing real files in `/Users/angeld/DailyOS-Data/` (`DAILYOS_DATA_DIR`), keeping app code (`WebProyect`) and personal data cleanly separated.
- **Zero `localStorage` / `sessionStorage` for Business State**: Never trap user data or progress in browser storage. *Narrow UI-only exception (`docs/specs/04-global-redesign.md`)*: `dailyos_theme` (`light` / `dark`) and `dailyos_sidebar_collapsed` only.

---

## 3. Learning & Practice Workflow (Math-for-ML / IOAI — 81-Lesson Curriculum)

- **Learner Profile**:
  - Preparing for **IOAI** (International Olympiad in Artificial Intelligence, targeting the official **IOAI 2027 Syllabus** plus supporting course topics).
  - Knows Python fundamentals; learns NumPy, pandas, `matplotlib`, and `plotly` for plotting models and data alongside the structured track order.
  - **Algebra (mastered)**: Do not re-teach basic algebra; use it directly as a foundation.
- **Official Curriculum (81 Lessons / 10 Tracks)**:
  - **Master Curriculum Map**: `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md` (Tracks `A`–`J`: `A14 · B9 · C17 · D8 · E7 · F11 · G3 · J2 · I7 · H3`, **81 lessons total**).
  - **Academic Plan & Integrity Rules**: `/Users/angeld/WebProyect/IOAI_PLAN.md` (course weekly deadlines, rankings, and high-school exams are ignored; academic integrity strictly forbids solving or hinting gradable course tasks).
  - **Binding Lesson & Visual Schema**: `/Users/angeld/WebProyect/LESSON_FORMAT.md` (`outline.md`, `meta.json`, `lesson.md`, `visuals.json`, `exercises.ipynb`, `solutions.md`, `review.json`) and quality contract `.agents/skills/lesson-authoring/SKILL.md`.
  - **Dependency-Driven Study Order**: Begins with **`B1 → A1 → B2 → A2 → A3 → B3 → B4 → B5 → A4 → B6 → B7 → B8 → B9`** (tools + first math), followed by Calculus (`A5–A9`), Probability & Statistics (`A10–A13`), Classical ML (`C1–C17` with `A14` before `C9`), Deep Learning (`D1–D8`), Vision & NLP (`E1–E7`, `F1–F11`), Advanced Generative/Audio/RL (`G1–G3`, `J1–J2`, `I1–I7`), and Contest Skills (`H1–H3` in parallel from Classical ML onward).
- **Depth & Tone**:
  - University-textbook / technical-book rigor calibrated by syllabus category (`T/B` = full derivations + from-scratch NumPy/Python code + library usage; `P` = operational usage, parameters, output interpretation, failure modes; `M` = downstream ML math with visual intuition; `H` = timed contest workflows).
- **Datasets & Real-World Contexts**:
  - Use varied, realistic contexts across lessons (do not recycle the same toy dataset everywhere).
  - Plot concrete observations on labeled coordinate axes (`>= 2` declarative interactive visuals via `visuals.json` before formal theory).
  - Always label datasets explicitly as **Illustrative** or cite the **Public** source URL.
- **Coding Practice**:
  - Provide **Google Colab–compatible `.ipynb` notebooks** (`nbformat: 4`) with genuinely blank exercise cells (including `matplotlib` and `plotly` plotting tasks where relevant).
  - Do **not** embed an in-browser Python runner unless explicitly requested later.
- **Regulated Web Interaction & Closing**:
  - Clean textbook reading flow (at most 1–2 optional collapsed *Pause & Predict* blocks; no intrusive mid-page quizzes).
  - **Worked Solutions** (`solutions.md`) live on the website behind a **reveal-after-attempt** confirmation gate.
  - **Regulated Closing**: 5 interactive Mastery Check questions, a persisted **3-sentence explanation** saved to `~/DailyOS-Data/learning/` (or Supabase), and automatic **spaced-review scheduling** (`1, 3, 7, 14` days from `review.json`).

---

## 4. Technical Stack & Design Baseline

- **Frontend**: React 19 + TypeScript + Vite 8 + KaTeX + `three`.
- **Cloud & API**: Vercel (`vercel.json`, `api/gamification/*.ts`) + Supabase (`@supabase/supabase-js`, `AuthGate.tsx`, `supabase/schema.sql`, `supabase/gamification.sql`).
- **Local Persistence & Static Learning Sync**: `server/fsBridge.ts` (`DAILYOS_DATA_DIR=/Users/angeld/DailyOS-Data`) + `scripts/sync-learning.mjs` (`npm run sync:learning` -> `public/learning/`).
- **Visual Baseline (Dual Theme System — `Daylight Paper` & `Studio Mono`)**:
  - **Binding Specification**: All colors, structural borders, typography, progressive-disclosure patterns, motion rules, and Anti-Slop checks are defined strictly in `/Users/angeld/WebProyect/DESIGN_SYSTEM.md` (codifying `docs/specs/04-global-redesign.md`).
  - **Light Mode — `Daylight Paper` (default `07:00–20:59`)**: Warm paper canvas (`#F6F5F0`), elevated `#FFFFFF` cards (border `rgba(28,27,25,0.07)`, subtle shadow `0 1px 3px rgba(28,27,25,0.05)`), subtle surface `#EFECE6`, text `#1C1B19` / `#6B6860`, refined lavender accent `#7C5CFC`.
  - **Dark Mode — `Studio Mono` (default `21:00–06:59`)**: Warm matte charcoal canvas (`#141413`, zero pure `#000000`), `#1D1D1B` cards (border `rgba(255,255,255,0.06)`), subtle surface `#262623`, text `#F2F0EB` / `#9A968E`, soft lavender accent `#A78BFA`.
  - **Geometry & Typography**: `16px–20px` card radii, editorial serif (`Instrument Serif`) for page titles, clean sans (`Inter`) for body/buttons/tabs, `tabular-nums` strictly on numbers/clocks/grades, and progressive disclosure (forms/configs in modals, drawers, or popovers).
  - **Stats HUD Aesthetic**: `6` clean underline tabs (`Overview`, `Physical`, `Academic`, `IOAI`, `Library`, `Mental`), clean serif header, zero `01/`–`04/` numeric prefixes, and no duplicate internal clock (global shell timer only).
  - **Editorial & Learning Presentation**: Clean centered LaTeX math (KaTeX), left-bordered accent theorem callouts, and calm scannable reading flow.
  - **Personal Touch**: Full-height editorial Hero (`hero-hands.jpg`) on `Dashboard` and `.jpg` editorial cards on `Study`, `Practice`, and `Personal` hubs.
  - **Initial Data Seeding**: Pre-fill only the Weekly Timetable (`schedule.json`) and initial RPG catalog/exercises (`server/seed.ts`); leave personal user logs and finances cleanly at `0 €` on first run.

---

## 5. Roadmap & Spec-Driven Evolution

- [x] **Phase 1 — App Shell, Local FS Bridge & Core Workspace Pillars**: Unified `DesignLab.tsx` platform with `Home`, `Planning` (`TaskBoard`, `WeeklyTimeline`, `Timetable`), `Personal` (`Notes`, `Habits`, `Finances`, `Workouts`, `Projects`), and `server/fsBridge.ts` backed by `/Users/angeld/DailyOS-Data/`.
- [x] **Phase 2 — Cloud Persistence (`Supabase` + `Vercel`) & IOAI Monochrome Reader**: `AuthGate`, Postgres RLS (`supabase/schema.sql`), `npm run sync:learning` (`public/learning/`), KaTeX, 7 declarative `visuals.json` renderers, Colab `.ipynb` download, *reveal-after-attempt*, Mastery Check, 3-sentence reflection, and 1/3/7/14-day spaced review (`B1`, `A1`, `B2` live).
- [x] **Phase 3 — `Stats` RPG Gamification (Phases 1–4)**: Core quota/wallet/check-ins, Physical Gym/Club/GAM tree, Academic weighted categories + exam collateral sync, IOAI deliverables, Library synthesis, and Mental Agility (`15 cr/day` cap).
- [x] **Phase 4 — Global Redesign (`Specs 04–06`), Interactive Labs & Bidirectional Finances**: Dual theme system (`Daylight Paper` `#F6F5F0` + `Studio Mono` `#141413`), collapsible Global Sidebar + Global Study Timer (`Free | IOAI | Study`), `Planning` (`List | Week | Month | Timeline` + Vacations), `Study` (`Overview`, `Class` PAU + `Physics Lab` 65/35 + `Dihedral Studio` 3D, `Olympiads`, 3-state `Notes`, `Independent` Electronics course), `Practice` `2×2` Hub (Chess telemetry-only via Chess.com/Lichess), `Personal` `2×2` Hub (`Habits`, multi-vault `Finances` starting at `0 €`, `Workouts`, `Projects`), and `Stats` 6-tab redesign with 50% vacation-week quota reduction.
- [ ] **Ongoing — Spec-First Feature Delivery (`docs/specs/`) & IOAI Curriculum Expansion**: Every new module/feature is designed and closed under `/Users/angeld/WebProyect/docs/specs/<spec-id>-<slug>.md` before implementation on a dedicated Git branch, while the external IOAI Study Preparation Agent authors remaining curriculum lessons (`A2`, `A3`, `B3`+ in `/Users/angeld/DailyOS-Data/learning/lessons/`).

---

## 6. Multi-Agent Coordination & Unified Command Protocol

DailyOS operates under a **Unified Command** architecture: the **Master Orchestrator Agent** owns **Web Design, UX, and Platform Development** (executing through its 5 internal specialist subagents: `dailyos-storage-architect`, `dailyos-frontend-builder`, `dailyos-dataviz-lab`, `dailyos-qa-auditor`, and `dailyos-ops-sync`), coordinated with **OpenCode** via shared contracts (`AGENTS.md` + `docs/specs/`), while the **IOAI Study Preparation Agent** is the sole independent external conversation, owning academic planning and lesson authoring. All coordination happens through real files on disk rather than isolated chat memory:

- **Shared Control & Context Files**:
  - `/Users/angeld/WebProyect/AGENTS.md` — Master engineering, folder ownership, anti-collision, and `Stats` business rules contract shared by Antigravity and OpenCode.
  - `/Users/angeld/WebProyect/docs/specs/README.md` — Spec-first, one-branch-per-feature workflow guide (`docs/specs/<spec-id>-<slug>.md`).
  - `/Users/angeld/WebProyect/PROJECT_CONTEXT.md` — Product vision, workspace map, and curriculum architecture (100% English).
  - `/Users/angeld/WebProyect/DESIGN_SYSTEM.md` — Binding visual law (**Dual Theme System: `Daylight Paper` `#F6F5F0` + `Studio Mono` `#141413`**).
  - `/Users/angeld/WebProyect/LESSON_FORMAT.md` — Binding file, declarative `visuals.json`, and loader API specification for all 81 lessons.
  - `/Users/angeld/WebProyect/IOAI_PLAN.md` & `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md` — Operational IOAI academic study plan, 81-lesson dependency map, and strict academic integrity rules (owned by the IOAI Study Preparation Agent; lesson assets live in `/Users/angeld/DailyOS-Data/learning/lessons/`).
  - `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md` — Global operational snapshot tracking active phase status, module readiness, and system health alerts.
  - `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md` — Cross-agent synchronization inbox and chronological handoff log connecting the external IOAI Study Preparation Agent with the Master Orchestrator.

- **Mandatory Handoff Rule**:
  - Whenever an agent closes a significant change to the **study plan, lessons, custom visual requests, or platform contracts**, it **must append a brief dated note at the bottom of `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md`** stating **what was decided** and **which file(s) were created or updated**.
  - Before making cross-cutting changes to shared schemas, navigation, or lesson formats, agents must check `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md`, `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md`, and `/Users/angeld/WebProyect/AGENTS.md` to avoid overwriting recent work.
