# DailyOS Design System — `Daylight Paper` & `Studio Mono`

> **Single Source of Visual Law**: This document defines the binding visual, structural, typographic, interactive, and QA rules for DailyOS (`/Users/angeld/WebProyect`), codifying `docs/specs/04-global-redesign.md`. All frontend UI (`src/`) and web-native visualizations must conform strictly to these specifications.
>
> *Supersedes the earlier Tactical Violet / `#000000` terminal styling, hard `1px` boxy wireframe look, `2px` radii, and `01/`–`04/` prefixes.*

---

## 1. Aesthetic Synthesis

DailyOS uses a calm, modern, scannable **dual-theme system** tuned to the time of day, with smooth CSS variable transitions via `:root` and `[data-theme="light"]` / `[data-theme="dark"]`:

1. **Light Mode — `Daylight Paper` (default during daytime `07:00–20:59`)**:
   - Warm paper canvas (`#F6F5F0`) — never a harsh pure `#FFFFFF` page background.
   - Elevated `#FFFFFF` cards with a barely-there shadow (`0 1px 3px rgba(28,27,25,0.05)`) and hairline border (`rgba(28,27,25,0.07)`).
   - Warm subtle surface (`#EFECE6`) for pills, soft inputs, and hover states.
   - Refined lavender accent (`#7C5CFC`) — never neon.
2. **Dark Mode — `Studio Mono` (default at night `21:00–06:59`)**:
   - Warm matte charcoal canvas (`#141413`) — zero pure `#000000`.
   - Surface cards (`#1D1D1B`) with `16px–20px` radii and subtle border (`rgba(255,255,255,0.06)`).
   - Subtle surface (`#262623`) for pills, soft inputs, and hover states.
   - Soft lavender accent (`#A78BFA`).
3. **Structured Workspace & Learning Continuity**:
   - Dynamic 10-track / 81-lesson IOAI curriculum wired to `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md`, `lessons/<ID>-<slug>/meta.json`, and `progress.json` (plus `exercises.ipynb`, *reveal-after-attempt* `solutions.md`, Mastery Check, 3-sentence summary, and 1/3/7/14-day spaced review).
   - Existing engines (`Stats` formulas, `Physics Lab`, `Dihedral 2D+3D`, `PAU Exercises`, IOAI lesson reader) inherit the new dual tokens and typography without changing business logic.

---

## 2. Exact CSS Design Tokens

All styling in `src/` must source surfaces, borders, text, and accents from these semantic tokens:

```css
:root,
[data-theme="light"] {
  /* Daylight Paper — default daytime (07:00–20:59) */
  --bg-canvas: #F6F5F0;
  --bg-surface: #FFFFFF;
  --bg-subtle: #EFECE6;
  --border-subtle: rgba(28, 27, 25, 0.07);
  --shadow-card: 0 1px 3px rgba(28, 27, 25, 0.05);

  --text-primary: #1C1B19;
  --text-secondary: #6B6860;
  --accent: #7C5CFC;

  /* Shared Semantics */
  --sem-success: #16A34A;
  --sem-success-soft: #22C55E;
  --sem-warning: #F59E0B;
  --sem-danger: #EF4444;

  /* Geometry */
  --radius-card: 16px;      /* 16px–20px range on cards & modals */
  --radius-card-lg: 20px;

  /* Typography */
  --font-serif: "Instrument Serif", Georgia, serif;
  --font-sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

[data-theme="dark"] {
  /* Studio Mono — default night (21:00–06:59) */
  --bg-canvas: #141413;
  --bg-surface: #1D1D1B;
  --bg-subtle: #262623;
  --border-subtle: rgba(255, 255, 255, 0.06);
  --shadow-card: none;

  --text-primary: #F2F0EB;
  --text-secondary: #9A968E;
  --accent: #A78BFA;
}
```

### Token Usage Matrix

| Token | Daylight Paper (`light`) | Studio Mono (`dark`) | Role |
|---|---|---|---|
| `--bg-canvas` | `#F6F5F0` | `#141413` | Root viewport background (warm paper / warm matte charcoal) |
| `--bg-surface` | `#FFFFFF` | `#1D1D1B` | Elevated cards, modals, drawers, and primary containers |
| `--bg-subtle` | `#EFECE6` | `#262623` | Pills, soft inputs, secondary chips, and hover states |
| `--border-subtle` | `rgba(28,27,25,0.07)` | `rgba(255,255,255,0.06)` | Soft structural hairlines and card borders |
| `--shadow-card` | `0 1px 3px rgba(28,27,25,0.05)` | `none` | Subtle elevation for cards in Light Mode only |
| `--text-primary` | `#1C1B19` | `#F2F0EB` | Headings, active metrics, primary row text |
| `--text-secondary` | `#6B6860` | `#9A968E` | Subtitles, metadata, secondary labels, timestamps |
| `--accent` | `#7C5CFC` | `#A78BFA` | Primary actions, active tabs, progress rings/bars, focus rings |
| `--sem-success` | `#16A34A` / `#22C55E` | `#22C55E` / `#16A34A` | Completed, healthy, or grade `>= 9` |
| `--sem-warning` | `#F59E0B` | `#F59E0B` | Focus, upcoming exams, loaded/caution states |
| `--sem-danger` | `#EF4444` | `#EF4444` | Real alerts, debtor/danger, injured, or grade `< 7` |

### UI-Only `localStorage` Exception
Business and user data **never** live in `localStorage` or `sessionStorage`. Strictly and exclusively **two UI-preference keys** are permitted in `localStorage`:
- `dailyos_theme` — `'light'` or `'dark'` (when manually toggled; otherwise defaults by local time: `07:00–20:59` light, `21:00–06:59` dark).
- `dailyos_sidebar_collapsed` — boolean state of the collapsible sidebar.

---

## 3. Subject Identity Tokens

Weekly Timetable, Agenda, Study (`Class` cards), and Academic panels preserve subject identity using restrained, legible pastel washes / color dots paired cleanly with `--text-primary` in **both** `Daylight Paper` and `Studio Mono`:
- Prefer a compact color dot alongside the subject name (do not repeat the subject name twice or duplicate `"Today"` labels).
- Calendar blocks use soft pastel fills with high text contrast in both light and dark modes — never harsh neon blocks.
- Keep `Academic` subject colors consistent across `Study`, `Planning`, and `Stats`.

---

## 4. Geometric, Structural & Typographic Rules

### 4.1 Card Surfaces & Radii
- Standard cards, Bento modules, and modals use `border-radius: 16px`–`20px` (`--radius-card` / `--radius-card-lg`).
- Light Mode cards use `--bg-surface` (`#FFFFFF`), `1px solid rgba(28,27,25,0.07)`, and the single subtle shadow `0 1px 3px rgba(28,27,25,0.05)`.
- Dark Mode cards use `--bg-surface` (`#1D1D1B`), `1px solid rgba(255,255,255,0.06)`, and clean matte separation (no glows).
- **Zero pure `#000000` canvas**, **zero decorative gradients**, and **zero heavy/glowing shadows** (`text-shadow` glows or colored/blurred neon `box-shadow` / `drop-shadow`).

### 4.2 Typography Hierarchy
- **Page Titles (`Dashboard`, `Study`, `Planning`, `Practice`, `Stats`)**: Editorial serif (`Instrument Serif`) for calm visual hierarchy.
- **Body, Buttons, Tabs & Labels**: Clean sans-serif (`Inter`) across the entire interface.
- **Numeric Precision**: Apply `font-variant-numeric: tabular-nums` **only** on numbers, clocks, counters, and grades. **Do not** apply blanket monospace to buttons, navigation tabs, or paragraphs.
- **KaTeX & Callout Blocks**: Clean centered display equations in `--text-primary` on `--bg-surface` or `--bg-subtle`, with `border-left: 2px solid var(--accent)` for theorem/intuition callouts.

### 4.3 Navigation, Headers & Zero Clutter
- **Zero `01/`–`04/` prefixes** on cards, panel headers, or tabs.
- **Zero duplicate clocks inside `Stats`**: display time/timer only via the global shell indicator.
- **Underline tabs** for section switching (e.g., `Stats`: `Overview`, `Physical`, `Academic`, `IOAI`, `Library`, `Mental`; `Study`: `Overview`, `Class`, `IOAI`, `Independent`).
- **Collapsible Left Sidebar**: defaults collapsed (`~56px`, icons + tooltips) with subtle expand toggle (`~210px`), theme toggle (sun/moon), and compact timer indicator at the bottom; clean bottom navigation on narrow/mobile viewports.

### 4.4 Minimalist Mathematical & Telemetry SVG Diagrams
- Keep line strokes crisp (`1px`–`1.5px`) with `--text-secondary` / `--border-subtle` axes and `--accent` / semantic series colors.
- Functional SVG chart fills (e.g., radar polygon `<linearGradient>` in `src/gamification/`) remain permitted when clearly functional and restrained.

---

## 5. Mandatory Pattern: Progressive Disclosure (Forms, Editing & Reminders)

Interfaces stay serene and scannable at rest. **Permanently open edit forms, configuration bars, or long history lists are prohibited by default.**

1. **Modals, Drawers & Popovers**: Move creation, editing, logging, and configuration flows (`+ Add`, `+ New task`, `Log`, `Edit`, `Config`, Interrail transactions, manual social leaks, Academic weight editing) into lightweight modals, drawers, or popovers triggered by discreet actions.
2. **Inline Triggers**: Where quick inline entry fits naturally, render only clean data rows (or a quiet empty state) until the user opens the trigger; auto-focus on open, commit on `Enter`, dismiss on `Escape`.
3. **Exception — `Quick Notes`**: May render an integrated bare `<textarea>` directly inside its surface (`border: none`, `background: transparent`, `outline: none`, `resize: none`) persisting cleanly to disk/Supabase.
4. **Automatic Daily Modals**: `5S Check-in` (first open of the day if unrecorded) and `Night Close` (from `21:00` if day remains open) appear as dismissible modals with a quiet `"Later"` action.

---

## 6. Visual Architecture of `#/learning` (Dynamic 10-Track / 81-Lesson Curriculum)

The `#/learning` workspace remains dynamically backed by `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md`, `lessons/<ID>-<slug>/` (per `/Users/angeld/WebProyect/LESSON_FORMAT.md`), and `progress.json`, styled with `Daylight Paper` / `Studio Mono`:

1. **Curriculum Header & Track Selector (`A`–`J`)**:
   - Editorial serif title, live completion progress (`X / 81 lessons completed`), due spaced-review indicator, and clean rectangular/underline filter tabs for Dependency Order and Tracks `A`–`J`.
2. **Lesson Cards (`<ID>-<slug>`)**:
   - Rounded surface cards (`--bg-surface`, `16px–20px` radius, `--border-subtle`) showing lesson ID, category/status pill (`READY` / `DRAFT` / `QUEUED` / `COMPLETED`), minimalist SVG micro-diagram, title, tags, and reading/practice estimate.
3. **Lesson Workspace**:
   - **Lesson & Visuals (`lesson.md` + `visuals.json`)**: 7-section textbook stream with KaTeX math, declarative visuals (`ILLUSTRATIVE` / `PUBLIC` provenance tags), and callout blocks (`INTUITION`, `DEFINITION`, `MISTAKE`, `IOAI`).
   - **Colab `.ipynb` Lab (`exercises.ipynb`)**: Overview, provenance note, and download CTA.
   - **Worked Solutions (`solutions.md`)**: *Reveal-after-attempt* confirmation gate persisting attempt state before showing derivations and reference code.
   - **Closing & Spaced Review (`review.json`)**: 5-question Mastery Check, persistent 3-sentence summary completion gate, and automatic 1/3/7/14-day review scheduling.

---

## 7. Anti-Slop Blacklist (QA Verification)

The following patterns are **strictly forbidden** anywhere in `src/` and `index.html`:

| Category | Forbidden Pattern | Required Replacement |
|---|---|---|
| Legacy Green / Deep Pine | `#63c195`, `#111d18`, `#264a3b`, `#3d755b`, `deep pine`, `mineral sage` | `Daylight Paper` / `Studio Mono` tokens (`#7C5CFC` / `#A78BFA`, `#F6F5F0` / `#141413`) |
| Pure Black Dark Canvas | `#000000` background surfaces | `--bg-canvas: #141413` (`Studio Mono`) |
| Numeric Prefixes | `01/`, `02/`, `03/`, `04/` card/tab prefixes | Clean text headers and underline tabs |
| Duplicate Clocks | Secondary clock widget inside `Stats` | Single global timer/clock in shell |
| Blanket Monospace | Monospace font on buttons, tabs, or body copy | `Inter` sans-serif; `tabular-nums` on numeric values/clocks/grades only |
| Decorative Gradients & Glows | `radial-gradient`, decorative CSS `linear-gradient`, colored/blurred glow `box-shadow` or `drop-shadow` | Flat surfaces + single subtle card shadow in Light Mode (`0 1px 3px rgba(28,27,25,0.05)`) |
| Open Forms by Default | Permanently expanded edit/config/transaction forms | Modals, drawers, popovers, or inline triggers (Progressive Disclosure) |
| Explanatory Panel Captions | Helper sentences below panels describing what the UI does | Clean headers, labels, and empty states only |
| Unauthorized `localStorage` | Storing tasks, habits, notes, grades, finances, or RPG state in `localStorage` / `sessionStorage` | Supabase + `/Users/angeld/DailyOS-Data/` (`localStorage` strictly limited to `dailyos_theme` and `dailyos_sidebar_collapsed`) |

*Note: Semantic Emerald (`#22C55E` / `#16A34A`), Amber (`#F59E0B`), and Soft Red (`#EF4444`), card radii (`16px–20px`), the subtle Light Mode card shadow (`0 1px 3px rgba(28,27,25,0.05)`), and functional SVG chart fills are explicitly approved.*

### Mandatory QA Verification Checks
`dailyos-qa-auditor` must verify in `/Users/angeld/WebProyect/`:
1. **Legacy green exclusion**: `grep -rnE "#63c195|#111d18|#264a3b|#3d755b" src/ index.html` → **0 matches**.
2. **Decorative gradient / glow exclusion**: `grep -rnE "drop-shadow|radial-gradient|text-shadow" src/ index.html` → **0 matches** (and any CSS `linear-gradient` must be strictly functional SVG/chart use only, never decorative cards).
3. **`localStorage` audit**: `grep -rnE "localStorage|sessionStorage" src/` → only `dailyos_theme` and `dailyos_sidebar_collapsed` allowed.
4. **UI cleanliness**: Confirm zero `01/`–`04/` prefixes, zero duplicate `Stats` clock, zero open edit/config forms by default, and 100% English UI copy.

---

## 8. Motion System & Tactile Feedback

DailyOS motion is calm, crisp, and purposeful — engineered to feel instantaneous (`< 400ms` Doherty threshold) with zero elastic bounce or decorative flourishes. All 8 rules below are binding across `src/`:

1. **Asymmetric Curves & Durations (No Elastic Bounce)**:
   - **Enter** (modals, popovers, dropdowns): `180ms cubic-bezier(0.16, 1, 0.3, 1)` (`ease-out`), animating from `scale(0.96)` and `opacity: 0` (never from `scale(0)`), with `transform-origin` anchored relative to the trigger.
   - **Exit**: shorter and faster — `110ms ease-in`.
   - **On-screen glide** (sidebar expand/collapse, active tab indicator): `200ms ease-in-out`.
   - **GPU-accelerated properties only**: animate `transform` and `opacity` exclusively; never animate `top`, `left`, or `width` on frequent interactions.
   - **Reduced motion**: always include `@media (prefers-reduced-motion: reduce)` to disable keyframe animations and collapse transition durations cleanly.

2. **Instant Theme Switch**:
   - Apply `.theme-switching` (`transition: none !important`) for a single frame during `Daylight Paper` ↔ `Studio Mono` switching so every surface snaps in sync with zero laggy cross-fade desync.
   - Animate **only** the Sun/Moon toggle icon with a `150ms` crossfade and subtle blur (`dosThemeIconSwap`).

3. **Press Feedback**:
   - Buttons, chips, pills, and interactive cards respond with `transform: scale(0.97)` on `:active` (`~100ms`).

4. **Sidebar Tooltip Skip Delay**:
   - Collapsed (`56px`) sidebar icons display their floating tooltip after a `300ms` delay on initial hover, then `0ms` skip-delay when moving across sibling icons within a `500ms` warm window.

5. **Tab Pill / Underline Glide**:
   - Active indicators in `Stats`, `Study`, `Dashboard → Agenda`, and `Planning` slide smoothly using GPU `transform` (`translate3d` + `scaleX`).

6. **Smooth `height: auto`**:
   - Collapsible panels and accordions (`Agenda → Week`, `Zetamac` `Recent sprints`, `Planning` `Weekly Timetable`) animate via `grid-template-rows: 0fr → 1fr`.

7. **Contained Stagger (Short Hub Grids Only)**:
   - Apply a `25ms` stagger (`max 6–8` items) strictly on short card hubs (`Study → Class`, `Practice Hub`, `Personal` Hub).
   - **Never** apply stagger to long lists or data tables.

8. **Tactile Feedback & Doherty `< 400ms`**:
   - **Input error**: `240ms` horizontal `shake` (`Zetamac` and form validation).
   - **Completion**: subtle `260ms` `pulse` on task/habit completion.
   - **Destructive confirmation**: `~750ms` `Hold to confirm` progressive fill inside destructive buttons (**zero** `window.confirm()`).
   - **Async loading**: fixed-width `Button to progress` loading state on async buttons (`Save`, `Sync APIs`, submit) to prevent layout shift.
   - **Optimistic UI**: task/habit toggles update immediately with automatic rollback if persistence fails.
