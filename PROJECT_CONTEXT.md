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
  - **`Home`**: Bento overview with customizable banner (`~/DailyOS-Data/assets/banner.*` / Supabase), Today's Focus, active IOAI study card, quick habits, and live system telemetry.
  - **`Study` Hub**:
    - **IOAI Track (`LessonReaderView.tsx`)**: Dynamic 10-track / 81-lesson reader powered by `CURRICULUM.md`, KaTeX, declarative `visuals.json`, Colab `.ipynb` downloads, *reveal-after-attempt* solutions, Mastery Check, 3-sentence reflection, and spaced review. Static assets sync to `public/learning/` via `npm run sync:learning`.
    - **Class (`StudyHubViews.tsx`)**: Subject notes (`personal/subject-notes.json`) across all 8 2º Bachillerato subjects.
    - **PAU Exercises (`PauExercisesPanel.tsx`)**: Common KaTeX-rendered PAU exercise engine across all 8 subjects (`study/pau-exercises.json`) with JSON import/creation, collapsed rubric/solution, timer, idempotent frozen credit sync to `Stats → ACADEMIC`, and `Open in Lab` handoff.
    - **Physics Lab (`PhysicsLabView.tsx`)**: Phase 1 interactive 60fps HiDPI Canvas simulations for Blocks 1 & 2 (Orbits/3-Body, Electric Fields, Lorentz/Velocity Selector, Laplace, Biot-Savart, Faraday).
    - **Dihedral Lab (`DihedralLabView.tsx`)**: Technical Drawing II 2D CAD Sheet (9 tools + analytical snap) synchronized live with a Three.js 3D viewer (`PV`/`PH`/`LT`, `study/dihedral-scenes.json`).
  - **`Planning`**:
    - `TaskBoard` (`TODAY` / `OVERDUE` / `WEEK` / `ALL`, subject/priority filters, inline editing, subtasks, `+Xf cr` badges) + switchable `WEEK` / `MONTH` Calendar (`WeeklyTimeline.tsx`) with 2º Bachillerato `Timetable` (`schedule.json`), automatic exam slotting (`findScheduleSlotForExam`), and bidirectional synchronization with `Stats → ACADEMIC`.
  - **`Personal`**:
    - `Notes`, `Habits`, `Finances`, `Workouts`, and `Projects` (`ProjectsBentoView.tsx`, persisted in `personal/projects.json`).
  - **`Practice`** (5 live tabs):
    - `Typing Lab` (`practice/typing.json`, `>= 96%` accuracy grants `+5 cr/day`), `Zetamac` Zen mode (`ZetamacPractice.tsx`, `>= 60s` sprint grants `+5 cr/day`), `Chess Dojo` (`ChessDojoView.tsx` + `ChessBoardSvg.tsx` + single-threaded `stockfish.js` WASM under `public/stockfish/`, Lichess daily live, 180 curated puzzles, 5 endgames, coordinates, `practice/chess-dojo.json`), `Timed Practice` (`TimedPracticeView.tsx` for IOAI/Algorithms + 2º Bach exam routing), and `Whiteboard Lab` (`WhiteboardLab.tsx` with Isometric, Dihedral `LT`/`PV`/`PH`, Inclined Plane `30°`, Cartesian axes, and Vector/Compass tools).
  - **`Stats`** (`src/gamification/` — Phases 1–4 + **`A1 — MONOLITH`** & **`2 — HOLO WIREFRAME`**):
    - 3-band Bento HUD (`SystemHub.tsx`), 6-axis Player Hexagon (`HudVisuals.tsx`), `ENERGY & QUOTA` (`180 cr` base weekly quota), `NEXT QUEST` synced from `Planning`, `SOCIAL MEDIA LEAKS (iOS)`, `14-DAY PERFORMANCE TREND`, `INTERRAIL CAMPAIGN` (`850 €` vault + `20 €` free cap), `QuickCheckinModal` with `AnatomicalScannerSvg`, `ShopModal`, `EventStatusModal`, and dedicated sub-panels (`AcademicPanel`, `LiveGymLogger`, `ClubAndHomePanel`, `GamSkillTree`, `IoaiPanel`, `LibraryPanel`, `MentalAgilityPanel`).
  - **Persistent Global Topbar Timer (`GlobalTimerContext` + `TopbarTimerWidget`)**: Wall-clock anchored (`Date.now()` + `visibilitychange`) countdown/stopwatch timer always accessible in `.dlab-topbar__right`, unified across `Timed Practice` and `LiveGymLogger`.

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
- **Zero `localStorage` / `sessionStorage`**: Never trap user state or progress in browser storage.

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

- **Frontend**: React 19 + TypeScript + Vite 8 + KaTeX + `chess.js` + `stockfish.js` (WASM) + `three`.
- **Cloud & API**: Vercel (`vercel.json`, `api/gamification/*.ts`) + Supabase (`@supabase/supabase-js`, `AuthGate.tsx`, `supabase/schema.sql`, `supabase/gamification.sql`).
- **Local Persistence & Static Learning Sync**: `server/fsBridge.ts` (`DAILYOS_DATA_DIR=/Users/angeld/DailyOS-Data`) + `scripts/sync-learning.mjs` (`npm run sync:learning` -> `public/learning/`).
- **Visual Baseline (Field-Guide Technical Minimalism — Tactical Violet over Obsidian)**:
  - **Binding Specification**: All colors, structural borders, typography, progressive-disclosure patterns, and Anti-Slop rules are defined strictly in `/Users/angeld/WebProyect/DESIGN_SYSTEM.md`.
  - **Primary Aesthetic Direction**: Obsidian & pure-black/deep-violet flat architectural surfaces (`--bg: #0a0c0b`, `--bg-panel: #0d100f`, `--bg-elev: #121614`, `--header-wash: #141022`, `--surface-violet-elev: #1a142d`) joined by `1px` structural hairlines (`--border: #1e1a2e`), `8px` corner registration ticks (`--border-strong: #2b2442`), **Tactical Violet** accents (`#a78bfa` / `#8b5cf6` / `#c4b5fd` / `#A855F7` / `#C084FC`), and crisp `2px`/`1px` geometry—with zero `box-shadow`, zero `drop-shadow`, and zero decorative gradients.
  - **Stats HUD Aesthetic**: **`A1 — MONOLITH`** 3-band Bento Grid (clean serif header, zero numeric `01/`..`04/` prefixes, single global `.dlab-topbar` clock) paired with **`2 — HOLO WIREFRAME`** modals and `AnatomicalScannerSvg`.
  - **Editorial & Learning Presentation**: Dual-tone headings (`#ecefed` / `#7d8681`), clean centered LaTeX math (KaTeX), Quiet Progressive Disclosure inline inputs, and left-bordered Tactical Violet theorem callouts.
  - **Personal Touch**: Customizable Home banner loaded from `~/DailyOS-Data/assets/banner.*` (minimal fallback when absent) without cluttering the Study workspace.
  - **Initial Data Seeding**: Pre-fill only the Weekly Timetable (`schedule.json`) and initial RPG catalog/exercises (`server/seed.ts`); leave personal user logs cleanly empty on first run.

---

## 5. Roadmap & Spec-Driven Evolution

- [x] **Phase 1 — App Shell, Local FS Bridge & Core Workspace Pillars**: Unified `DesignLab.tsx` platform with `Home`, `Planning` (`TaskBoard`, `WeeklyTimeline`, `Timetable`), `Personal` (`Notes`, `Habits`, `Finances`, `Workouts`, `Projects`), and `server/fsBridge.ts` backed by `/Users/angeld/DailyOS-Data/`.
- [x] **Phase 2 — Cloud Persistence (`Supabase` + `Vercel`) & IOAI Monochrome Reader**: `AuthGate`, Postgres RLS (`supabase/schema.sql`), `npm run sync:learning` (`public/learning/`), KaTeX, 7 declarative `visuals.json` renderers, Colab `.ipynb` download, *reveal-after-attempt*, Mastery Check, 3-sentence reflection, and 1/3/7/14-day spaced review (`B1`, `A1`, `B2` live).
- [x] **Phase 3 — `Stats` RPG Gamification (Phases 1–4) & `A1 — MONOLITH` Redesign**: Core quota/wallet/check-ins, Physical Gym/Club/GAM tree, Academic weighted categories + exam collateral sync, IOAI deliverables, Library synthesis, Mental Agility (`15 cr/day` cap), and `A1 — MONOLITH` + `2 — HOLO WIREFRAME` HUD.
- [x] **Phase 4 — Global Timer, `Practice` Reformulation & `Study` Interactive Labs (`Specs 00–03`)**: Persistent `GlobalTimerContext` + `TopbarTimerWidget`, `Zetamac` Zen, `Chess Dojo` (Stockfish WASM + 180 curated puzzles + endgames + Lichess daily), `Timed Practice`, `Whiteboard Lab`, `PAU Exercises` (all 8 subjects), `Physics Lab` (Phase 1 Blocks 1 & 2), and `Dihedral Lab` (2D CAD + Three.js 3D viewer).
- [ ] **Ongoing — Spec-First Feature Delivery (`docs/specs/`) & IOAI Curriculum Expansion**: Every new module/feature is designed and closed under `/Users/angeld/WebProyect/docs/specs/<spec-id>-<slug>.md` before implementation on a dedicated Git branch, while the external IOAI Study Preparation Agent authors remaining curriculum lessons (`A2`, `A3`, `B3`+ in `/Users/angeld/DailyOS-Data/learning/lessons/`).

---

## 6. Multi-Agent Coordination & Unified Command Protocol

DailyOS operates under a **Unified Command** architecture: the **Master Orchestrator Agent** owns **Web Design, UX, and Platform Development** (executing through its 5 internal specialist subagents: `dailyos-storage-architect`, `dailyos-frontend-builder`, `dailyos-dataviz-lab`, `dailyos-qa-auditor`, and `dailyos-ops-sync`), coordinated with **OpenCode** via shared contracts (`AGENTS.md` + `docs/specs/`), while the **IOAI Study Preparation Agent** is the sole independent external conversation, owning academic planning and lesson authoring. All coordination happens through real files on disk rather than isolated chat memory:

- **Shared Control & Context Files**:
  - `/Users/angeld/WebProyect/AGENTS.md` — Master engineering, folder ownership, anti-collision, and `Stats` business rules contract shared by Antigravity and OpenCode.
  - `/Users/angeld/WebProyect/docs/specs/README.md` — Spec-first, one-branch-per-feature workflow guide (`docs/specs/<spec-id>-<slug>.md`).
  - `/Users/angeld/WebProyect/PROJECT_CONTEXT.md` — Product vision, workspace map, and curriculum architecture (100% English).
  - `/Users/angeld/WebProyect/DESIGN_SYSTEM.md` — Binding visual law (*Field-Guide Technical Minimalism*, **Tactical Violet** over Obsidian).
  - `/Users/angeld/WebProyect/LESSON_FORMAT.md` — Binding file, declarative `visuals.json`, and loader API specification for all 81 lessons.
  - `/Users/angeld/WebProyect/IOAI_PLAN.md` & `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md` — Operational IOAI academic study plan, 81-lesson dependency map, and strict academic integrity rules (owned by the IOAI Study Preparation Agent; lesson assets live in `/Users/angeld/DailyOS-Data/learning/lessons/`).
  - `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md` — Global operational snapshot tracking active phase status, module readiness, and system health alerts.
  - `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md` — Cross-agent synchronization inbox and chronological handoff log connecting the external IOAI Study Preparation Agent with the Master Orchestrator.

- **Mandatory Handoff Rule**:
  - Whenever an agent closes a significant change to the **study plan, lessons, custom visual requests, or platform contracts**, it **must append a brief dated note at the bottom of `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md`** stating **what was decided** and **which file(s) were created or updated**.
  - Before making cross-cutting changes to shared schemas, navigation, or lesson formats, agents must check `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md`, `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md`, and `/Users/angeld/WebProyect/AGENTS.md` to avoid overwriting recent work.
