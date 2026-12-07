# Angel's Personal Daily Hub & ML Learning Lab — Project Context

> **Living Document**: This file serves as the single source of truth for the vision, architecture, rules, and roadmap of the project. Update it as design decisions, modules, and workflows evolve.

---

## 1. Vision ("The Website of My Life")

A local-first, personal daily workspace (**Life / Work OS**) running on Angel's Mac.

Currently, Angel's daily workflow is fragmented across separate tools (Notion for organization, a typing practice site, a study platform, standalone notes, etc.). This project unifies everything into a single, personalized, fast, local web application.

- **Language Policy**:
  - **Website UI, documentation & learning content**: 100% English.
  - **Chat / collaboration with Angel**: Spanish.
- **Architecture from Day 1**:
  - A modular personal hub inspired by Angel's current Notion main page, combining daily organization with dedicated workspaces.
  - **Active Priority Module**: **Learning** — specifically *Mathematics for Machine Learning & ML* (IOAI preparation).
  - **Planned Daily Modules (WIP)** *(derived from Angel's Notion Dashboard)*:
    - **Home Dashboard**: Top customizable banner (auto-loads `~/DailyOS-Data/assets/banner.*` if present, minimal fallback otherwise) + 2-zone Bento Grid:
      - *Zone 1 (Daily Focus)*: ML/IOAI Study Card, Today's Tasks, Pomodoro Timer (`25:00`) + Clock, Habits Tracker (Mon–Fri checkboxes + weekly `%`), Quick Notes.
      - *Zone 2 (Planning)*: Monthly Calendar, Weekly Timetable (*pre-filled* with 2ºB Bach schedule), Finances Summary (Incomes / Expenses / Net), Wishlist.
      - *(No separate Quick Actions box — inline creation directly inside each widget.)*
    - **Navigation**: Fixed minimal **Top Navbar** linking `Home` *(Active)* and dedicated workspaces (`Learning`, `Tasks`, `Notes`, `Habits`, `Projects`, `Finances`, `Typing`) shown as clean `WIP` views until each module is built one-by-one.

---

## 2. Core Principles & Non-Negotiables

### 2.1 Deep Theory + Heavy Visual Intuition (No Superficial Summaries)
- Deliver **thorough, deep theoretical understanding**—never brief or watered-down summaries.
- **Golden Rule**: Every theoretical concept must be heavily paired with **visual intuition** (interactive coordinate graphs, plotted observations, geometric/visual breakdowns). Avoid dry walls of text or bare abstract functions like `f(x) = x^2` without grounded context.

### 2.2 Dual Graphing Goal: Web Visuals + Learning Python Plotting (`matplotlib` & `plotly`)
- **On the Website**: High-contrast, interactive web charts on clearly labeled coordinate axes to build geometric and statistical intuition (rendered with a web-native interactive charting/visualization approach—not limited to or forced to use Plotly for the site UI).
- **In Python Exercises**: Actively teach `matplotlib` (`matplotlib.pyplot`) and `plotly` so Angel learns how to plot real data, functions, loss curves, and model behavior himself in Python code.

### 2.3 File-Driven Curriculum (Compatible with External Study Agent)
- A separate AI study agent manages Angel's study plan and generates new topics/lessons.
- The Learning module **must load lessons dynamically from clean, predictable local files/folders on disk** (e.g., structured Markdown/JSON + `.ipynb` files). Dropping a new lesson folder onto disk should make it appear seamlessly in the app without rewriting UI code.

### 2.4 100% Real Local File Storage on Mac (No `localStorage` / Browser-Only State)
- Everything—notes, task/organization state, lesson progress, study content, and notebooks—must persist as **real files in an independent local folder on Angel's Mac** (e.g., `~/DailyOS-Data/`, configurable via environment variable) so app code (`WebProyect`) and personal data never collide, and the external Study Agent can read/write lessons directly.
- Read/written via a lightweight local filesystem API/plugin in the Vite dev server.
- Never trap user data or progress in browser cache or `localStorage`.

---

## 3. Learning & Practice Workflow (Math-for-ML / IOAI — 81-Lesson Curriculum)

- **Learner Profile**:
  - Preparing for **IOAI** (International Olympiad in Artificial Intelligence, targeting the official **IOAI 2027 Syllabus** plus supporting course topics).
  - Knows Python fundamentals; has **not** learned NumPy or pandas yet; will learn `matplotlib` and `plotly` in Python for plotting models and data alongside the structured track order.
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
  - **Regulated Closing**: 5 interactive Mastery Check questions, a persisted **3-sentence explanation** saved to `~/DailyOS-Data/learning/`, and automatic **spaced-review scheduling** (`1, 3, 7, 14` days from `review.json`).

---

## 4. Technical Stack & Design Baseline

- **Frontend**: Vite + React + TypeScript.
- **Interactive Visualization**: Web-native interactive charts optimized for high-contrast coordinate plots (do not confuse this with Plotly—Plotly is a Python library Angel wants to *learn* in exercises, not a requirement for rendering the website's own charts).
- **Local Persistence**: Lightweight local Node/Vite filesystem bridge reading/writing directly to real files on Angel's Mac.
- **Offline Capability**: Fully functional offline locally (internet only needed when opening Google Colab).
- **Visual Baseline (Field-Guide Technical Minimalism — Obsidian + Deep Pine + Mineral Sage)**:
  - **Binding Specification**: All colors, structural borders, typography, progressive-disclosure patterns, and Anti-Slop rules are defined strictly in `/Users/angeld/WebProyect/DESIGN_SYSTEM.md`.
  - **Primary Aesthetic Direction**: Obsidian & deep pine flat architectural surfaces (`--bg: #0a0c0b`, `--bg-panel: #0d100f`, `--bg-elev: #121614`, `--header-wash: #111d18`) joined by `1px` structural hairlines (`#1c211f`), `8px` corner registration ticks (`#2b332f`), desaturated mineral sage accents (`#63c195`), and crisp `2px`/`1px` geometry—with zero shadows, zero glows, and zero decorative gradients.
  - **Editorial & Learning Presentation**: Dual-tone headings (`#ecefed` / `#7d8681`), zero-padded monospace indices (`01`..`09`), `■` panel header washes, bracketed monospace triggers (`[ + ADD ]`), Quiet Progressive Disclosure inline inputs, clean centered LaTeX math (KaTeX), and left-bordered mineral sage theorem callouts.
  - **Layout**: Desktop-first, fixed minimal top navbar + 2-zone architectural grid Dashboard, with high-contrast thin-stroke web-native coordinate charts tuned to the Obsidian + Mineral Sage palette.
  - **Personal Touch**: Customizable Home banner loaded automatically from `~/DailyOS-Data/assets/banner.*` (minimal fallback when absent) without cluttering the Learning workspace.
  - **Initial Data Seeding**: Pre-fill only the Weekly Timetable (`schedule.json`); leave all other dashboard data files (`tasks.json`, `habits.json`, `calendar.json`, `finances.json`, `wishlist.json`, `quick-notes.md`) cleanly empty on first run.

---

## 5. Roadmap & Immediate Next Steps

- [x] **Review Notion & Obsidian References**: Analyzed Angel's Notion Dashboard/Notes screenshots and initial dark reference; captured modules, layout patterns, and foundational dark direction (subsequently codified as Field-Guide Technical Minimalism in `DESIGN_SYSTEM.md`).
- [x] **Define Workspace Map, Dashboard UX & Disk Schema**: Locked fixed top navbar, 2-zone Bento Grid Dashboard (9 widgets), customizable `~/DailyOS-Data/assets/banner.*`, and real local file schema in `~/DailyOS-Data/` (pre-filling only Weekly Timetable).
- [x] **Phase 1 — Dashboard UI & Local Persistence**: Built the `Vite + React + TypeScript` app shell (`src/App.tsx`, `src/components/TopNav.tsx`), Vite filesystem bridge (`server/fsBridge.ts` reading/writing `~/DailyOS-Data/`), customizable banner (`~/DailyOS-Data/assets/banner.*`), 9 interactive Bento Grid widgets (`src/dashboard/widgets/*`) with pre-filled 2ºB Bach timetable and empty initial files, and clean `WIP` views for dedicated workspaces.
- [ ] **Phase 2 — Sub-Sections (Incremental)**: Upgrade `#/learning` and build remaining workspaces one by one. Immediate `#/learning` tasks before loading the first real lesson (`B1` → `A1`): install **KaTeX**, implement the dynamic filesystem loader reading `~/DailyOS-Data/learning/CURRICULUM.md` and `lessons/<ID>-<slug>/` via `server/fsBridge.ts` (per `LESSON_FORMAT.md`), build the declarative `visuals.json` renderers (`7` primitives), interactive Mastery Check + 3-sentence reflection + 1/3/7/14-day spaced review persistence, and replace the 6 hardcoded demo modules in `LearningView.tsx` and `StudyCardWidget.tsx` with the official **81-lesson / 10-track** curriculum.

---

## 6. Multi-Agent Coordination & Unified Command Protocol

DailyOS operates under a **Unified Command** architecture: the **Master Orchestrator Agent** owns **Web Design, UX, and Platform Development** (executing through its 5 internal specialist subagents: `dailyos-storage-architect`, `dailyos-frontend-builder`, `dailyos-dataviz-lab`, `dailyos-qa-auditor`, and `dailyos-ops-sync`), while the **IOAI Study Preparation Agent** is the sole independent external conversation, owning academic planning and lesson authoring. All coordination happens through real files on disk rather than isolated chat memory:

- **Shared Control & Context Files**:
  - `/Users/angeld/WebProyect/PROJECT_CONTEXT.md` — Single source of truth for product vision, architecture, and roadmap (maintained 100% in English).
  - `/Users/angeld/WebProyect/DESIGN_SYSTEM.md` — Binding visual law (*Field-Guide Technical Minimalism*, owned by Unified Command).
  - `/Users/angeld/WebProyect/LESSON_FORMAT.md` — Binding file, declarative `visuals.json`, and loader API specification for all 81 lessons.
  - `/Users/angeld/WebProyect/IOAI_PLAN.md` & `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md` — Operational IOAI academic study plan, 81-lesson dependency map, and strict academic integrity rules (owned by the IOAI Study Preparation Agent; lesson assets live in `/Users/angeld/DailyOS-Data/learning/lessons/`).
  - `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md` — Global operational snapshot tracking active phase status, module readiness, and system health alerts.
  - `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md` — Cross-agent synchronization inbox and chronological handoff log connecting the external IOAI Study Preparation Agent with the Master Orchestrator.

- **Mandatory Handoff Rule**:
  - Whenever an agent closes a significant change to the **study plan, lessons, custom visual requests, or platform contracts**, it **must append a brief dated note at the bottom of `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md`** stating **what was decided** and **which file(s) were created or updated**.
  - Before making cross-cutting changes to shared schemas, navigation, or lesson formats, agents must check `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md` and `/Users/angeld/DailyOS-Data/_control/MASTER_STATE.md` to avoid overwriting recent work.
