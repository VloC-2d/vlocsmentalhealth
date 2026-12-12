# DailyOS Design System — Field-Guide Technical Minimalism

> **Single Source of Visual Law**: This document defines the binding visual, structural, typographic, interactive, and Anti-Slop rules for DailyOS (`/Users/angeld/WebProyect`). All frontend UI (`src/`) and web-native mathematical visualizations must conform strictly to these specifications.

---

## 1. Aesthetic Synthesis

DailyOS unifies three disciplined visual references into a single **Field-Guide Technical Minimalism** system:

1. **Ref A — Architectural Field Guide (Geometry & Editorial Grid)**:
   - Void-dark background with `1px` structural hairlines and zero soft shadows.
   - `8px` corner registration ticks (`┌ ┐ └ ┘`, `1px solid var(--border-strong)`) framing hero/primary containers.
   - Zero-padded monospace indices (`01`..`09`, `[01]`, `[02]`).
   - Dual-tone editorial headings (`#ecefed` primary line + `#7d8681` secondary line, `font-weight: 500`, `letter-spacing: -0.03em`).
   - Bracketed monospace action triggers (`[ + ADD ]`, `[ START ]`) and fine `1px`-stroke geometric SVG diagrams with coordinate axes, degree/tick markers, and dotted reference lines.
2. **Ref B — Deep Pine & Mineral Sage (Instrument Surface & Hierarchy)**:
   - Obsidian + deep pine surface hierarchy (`#0a0c0b` → `#0d100f` → `#121614`).
   - Panel header strips tinted with `--header-wash` (`#111d18`) featuring a square glyph and uppercase monospace identifier (`■ 01 / TITLE`).
   - Desaturated mineral sage/jade accent (`#63c195`) — calm, technical, never neon.
   - Rectangular primary CTAs with directional arrow (`OPEN LEARNING TRACK →`) styled with `1px solid var(--accent-border)` and `--accent-wash`.
   - Crisp `2px` / `1px` structural radii (`--radius: 2px`, `--radius-sm: 1px`).
3. **Ref C — Deep-ML `Learn` Track Architecture (Dynamic 10-Track / 81-Lesson Curriculum)**:
   - Track telemetry header (`IOAI CURRICULUM // 10 TRACKS · 81 LESSONS`) wired dynamically to `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md`, `lessons/<ID>-<slug>/meta.json`, and `progress.json` (plus active track selector `A`–`J` and dependency-order path `B1 → A1 → B2 → ...`).
   - Curriculum lesson cards (`A1`–`J2`, `H1`–`H3`) with category/source badges (`T/P/B/M/H`), Cartesian/structural micro-diagrams, monospace tags, and disk-backed status badges (`READY` / `DRAFT` / `QUEUED` / `COMPLETED`).
   - Structured textbook + lab workspace (`lesson.md` with KaTeX & declarative `visuals.json`, downloadable `exercises.ipynb`, *reveal-after-attempt* `solutions.md`, interactive 5-question Mastery Check, 3-sentence summary persistence, and 1/3/7/14-day spaced review queue from `review.json`).

---

## 2. Exact CSS Design Tokens

All styling in `src/` must source colors, borders, and radii from these root tokens:

```css
:root {
  /* Surfaces (Obsidian + Deep Pine) */
  --bg: #0a0c0b;
  --bg-panel: #0d100f;
  --bg-elev: #121614;
  --header-wash: #111d18;
  --accent-wash: rgba(99, 193, 149, 0.08);

  /* Structural Borders */
  --border: #1c211f;
  --border-strong: #2b332f;
  --accent-border: #264a3b;

  /* Typography */
  --text: #ecefed;
  --text-secondary: #7d8681;
  --text-faint: #4e5652;

  /* Mineral Accents & Semantic Status */
  --accent: #63c195;
  --pos: #63c195;
  --neg: #cf6a6a;
  --warn: #cca45a;

  /* Geometry */
  --radius: 2px;
  --radius-sm: 1px;

  /* Fonts */
  --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-mono: "JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
}
```

### Token Usage Matrix

| Token | Role |
|---|---|
| `--bg` | Root viewport canvas (`#0a0c0b`) |
| `--bg-panel` | Default widget, card, and panel surface (`#0d100f`) |
| `--bg-elev` | Elevated row hover, active timetable block, or detail subpanel (`#121614`) |
| `--header-wash` | Panel header band (`■ INGREDIENTS` / `■ 01 / TITLE` style) |
| `--accent-wash` | Subtle mineral fill for primary CTAs, active tabs, and highlighted cells |
| `--border` | Standard `1px` architectural hairline dividers and grid lines |
| `--border-strong` | Corner registration ticks (`┌ ┐ └ ┘`), active frame edges, and heavy dividers |
| `--accent-border` | `1px` technical border on primary CTAs, active inputs (`border-bottom`), and selected module cards |
| `--text` | Primary headings, active metrics, primary data rows |
| `--text-secondary` | Second line of dual-tone titles, subtitles, secondary descriptions |
| `--text-faint` | Zero-padded indices, grid coordinates, inactive placeholders, timestamps |
| `--accent` | Active sage indicator `■`, arrow CTA text, chart primary series, active focus border |
| `--pos` / `--neg` / `--warn` | Positive/completed (`#63c195`), negative/expense/error (`#cf6a6a`), queued/warning (`#cca45a`) |

---

## 3. Timetable Subject Tokens (Ultra-Sober Mineral Washes)

Weekly Timetable (`schedule.json`) subject blocks must **never** use saturated or bright fills. Every subject uses an ultra-sober dark mineral wash (`7%`–`10%` opacity over `--bg-panel`) paired with a muted `2px` left border:

```css
:root {
  --subj-math-bg: rgba(99, 193, 149, 0.07);
  --subj-math-border: #3d755b;

  --subj-physics-bg: rgba(112, 162, 179, 0.07);
  --subj-physics-border: #466672;

  --subj-chemistry-bg: rgba(139, 179, 142, 0.07);
  --subj-chemistry-border: #527054;

  --subj-language-bg: rgba(173, 158, 122, 0.07);
  --subj-language-border: #6e634c;

  --subj-english-bg: rgba(132, 148, 176, 0.07);
  --subj-english-border: #515c70;

  --subj-history-bg: rgba(176, 134, 122, 0.07);
  --subj-history-border: #70534b;

  --subj-philosophy-bg: rgba(154, 150, 140, 0.07);
  --subj-philosophy-border: #605d56;

  --subj-general-bg: rgba(125, 134, 129, 0.06);
  --subj-general-border: #4e5652;
}
```

- Block corners: `border-radius: var(--radius-sm)` (`1px`).
- Border rule: `1px solid var(--border)` on top/right/bottom, `border-left: 2px solid <subj-border>` on left.
- Text inside subject blocks: `--text` (`12px`) for subject code/name, `--text-secondary` (`11px` monospace) for time slot or room.

---

## 4. Geometric, Structural & Typographic Rules

### 4.1 Surface Purity & Hairline Grid
- **Zero soft shadows**: never apply blurred `box-shadow` or `drop-shadow`.
- **Zero glows**: no `text-shadow` glow, no neon highlights, no translucent blur halos.
- **Zero decorative gradients**: surfaces are flat architectural planes (`--bg`, `--bg-panel`, `--bg-elev`, `--header-wash`).
- **Architectural Grid**: panels align cleanly along `1px solid var(--border)` edges with `1px` gaps or hairline dividers—never floating pillowy cards with heavy padding gaps.

### 4.2 Corner Registration Marks (`┌ ┐ └ ┘`)
Featured/protagonist containers (Hero Study Card, Zone headers/frames, Learning Module cards, Blueprint/Diagram viewports) use architectural corner ticks:
- Size: `8px × 8px` per corner.
- Stroke: `1px solid var(--border-strong)` (or `var(--accent-border)` / `var(--accent)` inside diagnostic/active SVG viewports).
- Implemented cleanly via CSS `::before`/`::after` or a lightweight `<CornerTicks />` wrapper using 4 `8px` corner `<span>` anchors (`border-top`/`border-left`, etc.).

### 4.3 Panel Headers (`■ 01 / TITLE`)
Standard widget and workspace panel headers follow Ref B:
- Background: `var(--header-wash)` (`#111d18`).
- Bottom rule: `1px solid var(--border)`.
- Left cluster: `6px × 6px` square glyph (`■`, sharp `0px` or `1px` radius) in `var(--accent)` or `var(--text)`, followed by monospace index and uppercase title (`01 / TODAY'S TASKS`, `■ INGREDIENTS`, `■ THE SOLUTION`).
- Right cluster: optional monospace telemetry (`3 / 5 DONE`, `25:00`, `READY`) or discreet bracket trigger (`[ + ADD ]`).
- Padding: compact (`8px 12px`).

### 4.4 Typography & Editorial Dual-Tone Headings
- **Dual-Tone Hero / Section Titles**:
  - Line 1: `color: var(--text)` (`#ecefed`).
  - Line 2: `color: var(--text-secondary)` (`#7d8681`).
  - Weight & tracking: `font-weight: 500; letter-spacing: -0.03em; line-height: 1.08`.
- **Monospace Telemetry & Indices**:
  - Font: `var(--font-mono)`, `font-variant-numeric: tabular-nums`.
  - Zero-padded indices: `01`, `02`, ..., `09` on cards/panels; `[01]`, `[02]` on section eyebrows.
  - Letter-spacing: `+0.06em` to `+0.10em` for uppercase `11px`–`12px` labels.
- **KaTeX & Callout Blocks**:
  - Clean centered display equations in `--text` on `--bg-panel` or `--bg-elev`.
  - Theorem / intuition callouts use `border-left: 2px solid var(--accent)`, `background: var(--bg-elev)`, `border-radius: var(--radius-sm)`, and a monospace header (`DEFINITION`, `GEOMETRIC INTUITION`, `KEY RESULT`).

### 4.5 Technical Buttons & CTAs
Two canonical button styles are allowed across DailyOS:
1. **Bracketed Monospace Trigger** (secondary / inline / toolbar actions):
   - Label format: `[ + ADD ]`, `[ + LOG ]`, `[ + EVENT ]`, `[ START ]`, `[ PAUSE ]`, `[ RESET ]`, `[ × ]`.
   - Styling: `font-family: var(--font-mono)`, `font-size: 11px`, `letter-spacing: 0.06em`, `background: transparent`, `border: none`, `color: var(--text-secondary)` → hover `color: var(--accent)`.
2. **Rectangular Technical CTA** (primary navigation / workflow actions):
   - Label format: `OPEN LEARNING TRACK →`, `DOWNLOAD .IPYNB →`, `REVEAL WORKED SOLUTION →`.
   - Styling: `background: var(--accent-wash)`, `border: 1px solid var(--accent-border)`, `color: var(--accent)`, `border-radius: var(--radius)`, `font-family: var(--font-mono)`, `font-size: 11px`, `text-transform: uppercase`, `letter-spacing: 0.08em`.
   - Hover: `border-color: var(--accent)`, `background: rgba(99, 193, 149, 0.14)` (no glow, no transform bounce).

### 4.6 Minimalist Geometric SVG Diagrams
- Stroke width: `1px` (max `1.5px` for primary plotted curve/vector).
- Elements: labeled Cartesian axes, dashed/dotted gridlines (`stroke-dasharray: 2 3`, `--border-strong`), angular ticks (`90°`, `135°`, `θ`), small square (`3px–4px`) or hollow circle node anchors, and monospace coordinate annotations (`x`, `y`, `Δy/Δx`).
- Color discipline: axes and grid in `--border-strong` / `--text-faint`, labels in `--text-secondary`, active mathematical curve/vector in `--accent` (`#63c195`), error/loss/negative delta in `--neg` (`#cf6a6a`).

---

## 5. Mandatory Pattern: "Quiet Progressive Disclosure" (Forms & Inputs)

Dashboard and workspace widgets must remain visually calm at rest. **Permanently open `<input>` boxes or `<form>` bars inside list widgets are strictly prohibited.**

### Required Behavior for `Tasks`, `Habits`, `Calendar`, `Finances`, and `Wishlist`
1. **Resting State (Default)**:
   - Render only clean data rows (or a minimal empty-state line like `NO ENTRIES RECORDED`) and a discreet bracketed monospace trigger in the panel header or footer (`[ + ADD ]`, `[ + LOG ]`, `[ + EVENT ]`).
   - Zero `<input>`, `<select>`, or `<textarea>` elements rendered in the DOM while closed.
2. **Expanded Inline Row (On Trigger Click)**:
   - Clicking the trigger opens a single minimal inline input row directly inside the list:
     - `background: transparent`
     - `border: none`
     - `border-bottom: 1px solid var(--accent-border)` (focus: `var(--accent)`)
     - `border-radius: 0`
     - `outline: none`
   - Must **auto-focus** immediately upon opening.
   - `Enter` validates and saves the item immediately to disk via the filesystem API, then resets/closes cleanly.
   - `Escape` or clicking `[ × ]` closes the inline row immediately without saving.
3. **Exception — `Quick Notes`**:
   - `Quick Notes` renders an integrated bare `<textarea>` directly inside its panel surface with **no inner box**:
     - `border: none`
     - `background: transparent`
     - `outline: none`
     - `resize: none`
     - Persists via debounced write to `quick-notes.md` on disk with a subtle monospace status indicator (`SAVED` / `SYNCING`).

---

## 6. Visual Architecture of `#/learning` (Dynamic 10-Track / 81-Lesson Curriculum)

The `#/learning` workspace implements a dynamic, file-driven learning interface backed by `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md`, `lessons/<ID>-<slug>/` (per `/Users/angeld/WebProyect/LESSON_FORMAT.md`), and `progress.json`:

### 6.1 Curriculum Telemetry & Track Selector (`A`–`J`)
- Eyebrow: `IOAI 2027 CURRICULUM // 10 TRACKS · 81 LESSONS` (or active track context, e.g. `TRACK B // PYTHON FOR DATA` / `DEPENDENCY PATH`).
- Dual-tone heading:
  - Line 1: `IOAI Preparation & ML Foundations` (`#ecefed`)
  - Line 2: `Visual Intuition, Theory & Python Plotting Lab` (`#7d8681`)
- Methodological summary: university-textbook rigor calibrated by syllabus category (`T/P/B/M/H`), declarative interactive visuals before formal theory, Google Colab `.ipynb` practice (`matplotlib` & `plotly`), and regulated closing.
- Live Disk Telemetry Strip (bound to `/Users/angeld/DailyOS-Data/learning/progress.json` and `/api/learning/lessons`):
  - `X / 81 LESSONS COMPLETED` (plus active track completion count and due spaced-review badge `N REVIEWS DUE`).
  - Segmented `1px`-bordered track/lesson progress strip (`--accent` fill for completed, `--accent-wash` for active/draft, `--bg-panel` for queued).
- **Track & Order Filter Strip**: Crisp rectangular `1px`-bordered filter tabs for `DEPENDENCY ORDER (B1 → A1 → ...)` and Tracks `A`–`J` (`A14 · B9 · C17 · D8 · E7 · F11 · G3 · J2 · I7 · H3`), plus a compact due-review queue indicator.

### 6.2 Dynamic Lesson Index Cards (`<ID>-<slug>`)
Architectural hairline grid with corner ticks (`┌ ┐ └ ┘`) populated dynamically from `CURRICULUM.md` and `meta.json`:
- Top row: lesson ID + dependency order (`B1 · #01`, `A1 · #02`) on left + category/status tags (`P · READY`, `B · DRAFT`, `M · QUEUED`, `COMPLETED`) on right.
- Center: minimalist `1px`-stroke SVG micro-diagram matched to the track/visual kind (`coordinate-plot`, `vector-space`, `distribution`, `heatmap-matrix`, `loss-landscape`, `diagram-flow`).
- Bottom: lesson title, concise monospace `syllabusTags`, and reading/practice estimate (`60M READ · 150M LAB`).

### 6.3 Selected Lesson Workspace (`LESSON_FORMAT.md`)
Structured with `■` `--header-wash` sub-bars and clean section/tab switching without intrusive mid-reading popups:
- **`01 Lesson & Visuals` (`lesson.md` + `visuals.json`)**:
  - Clean textbook reading stream rendering the 7 mandatory sections (`Motivation` → `Visual Intuition` → `Theory` → `Worked Examples` → `Code & Plotting` → `Common Mistakes & Contest Traps` → `Mastery Check`).
  - **KaTeX** inline (`$...$`) and centered display (`$$...$$`) equations styled in `--text` on `--bg-panel`/`--bg-elev`.
  - **Declarative Visuals (`::visual[<id>]`)**: Rendered natively from `visuals.json` (`coordinate-plot`, `vector-space`, `distribution`, `heatmap-matrix`, `loss-landscape`, `diagram-flow`, or registered `custom`), showing the automatic `ILLUSTRATIVE` or `PUBLIC` provenance tag from `meta.json > datasets`, and `1px`-track sliders/toggles (zero pill thumbs).
  - **Field-Guide Callouts**: `border-left: 2px solid var(--accent)` blocks for `[!INTUITION]`, `[!DEFINITION]`, `[!MISTAKE]`, and `[!IOAI]`, plus optional collapsed `<details>` *Pause & Predict* blocks (max 1–2 per lesson).
- **`02 Colab .ipynb Lab` (`exercises.ipynb`)**:
  - Exercise overview, dataset provenance note, blank-cell Python / `matplotlib` / `plotly` instructions, and `DOWNLOAD .IPYNB →` CTA streaming `/api/learning/lessons/:id/notebook` (no embedded in-browser Python runner).
- **`03 Worked Solutions` (`solutions.md`)**:
  - Gated behind a **reveal-after-attempt** confirmation interaction (`[ CONFIRM ATTEMPT & REVEAL SOLUTIONS ]`), persisting attempt confirmation to disk before revealing step-by-step KaTeX derivations, reference Python code, and expected plot geometry.
- **`04 Regulated Closing & Spaced Review` (`:::check` + `review.json`)**:
  - Interactive 5-question Mastery Check with immediate verification feedback.
  - Persistent **Explain It in 3 Sentences** text area saved to `~/DailyOS-Data/learning/progress.json` as the completion gate.
  - Automatic scheduling of spaced-review flashcards (`review.json`, `>= 6` cards) at **1, 3, 7, and 14 days** on disk.

---

## 7. Anti-Slop Blacklist (QA `grep`-Verifiable)

The following patterns are **strictly forbidden** anywhere in `src/` and `index.html`. Any match is a blocking `FAIL` in `dailyos-qa-auditor`:

| Category | Forbidden Pattern / Token | Replacement |
|---|---|---|
| Legacy Purple Theme | `#8b5cf6`, `#a78bfa`, `purple`, `violet` | `--accent` (`#63c195`), `--accent-border` (`#264a3b`) |
| Soft Shadows & Glows | `drop-shadow`, blurred/colored `box-shadow`, `text-shadow` glow | `1px solid var(--border)` / `--border-strong` |
| Decorative Gradients | `radial-gradient`, decorative `linear-gradient` | Flat `--bg`, `--bg-panel`, `--bg-elev`, `--header-wash` |
| Pill / Blobby Radii | `border-radius: 999px`, `9999px`, `>= 8px` (`8px`, `12px`, `16px`, `24px`, `50%` on cards/buttons/pills) | `--radius` (`2px`), `--radius-sm` (`1px`), or `0` |
| Neon / High-Saturation | Neon greens (`#00ff*`, `#22c55e`, `#39ff14`) or bright saturated timetable blocks | `--accent` (`#63c195`) & `--subj-*` mineral washes |
| Decorative Title Dots | Bullet/status dots (`•`) prefixed to section titles | `■` square glyph + zero-padded index (`■ 01 / TITLE`) |
| Open List Inputs | Permanently rendered `<input>` / `<form>` in `Tasks`, `Habits`, `Calendar`, `Finances`, `Wishlist` | Quiet Progressive Disclosure (`[ + ADD ]` → inline row) |
| Explanatory Captions Under Panels | A helper sentence placed **below a box/panel describing what it does** (e.g. `Click a task to edit · drag to move…`, `Click the text and start typing…`) | Rely on the panel header, labels and affordances; no explanatory footnote under panels. Empty-states only when there is genuinely no data. |

### Mandatory QA Verification Commands
`dailyos-qa-auditor` must verify compliance in `/Users/angeld/WebProyect/src/` via `grep`/`rg`:
1. Legacy palette check: `rg -n "#8b5cf6|#a78bfa|violet|purple" src/ index.html` → must return **0 matches**.
2. Anti-slop CSS check: `rg -n "drop-shadow|radial-gradient|linear-gradient|999px|9999px" src/ index.html` → must return **0 matches** (excluding strictly functional SVG/chart elements if explicitly justified—never decorative UI).
3. Soft box-shadow / large border-radius check: `rg -n "box-shadow|border-radius:\s*(8|10|12|14|16|20|24|50)" src/` → must return **0 matches**.
4. Quiet Progressive Disclosure check: inspect `Tasks`, `Habits`, `Calendar`, `Finances`, and `Wishlist` widgets to confirm `<input>` is only mounted when the inline creation state is toggled open.
