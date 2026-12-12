# DailyOS Lesson Format Specification (`LESSON_FORMAT`)

> **Version**: v1.0 — Binding Specification  
> **Scope**: All 81 lessons in `/Users/angeld/DailyOS-Data/learning/lessons/<ID>-<slug>/`  
> **Curriculum Map**: `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md`  
> **Quality Contract**: `/Users/angeld/WebProyect/.agents/skills/lesson-authoring/SKILL.md`  
> **Visual Law**: `/Users/angeld/WebProyect/DESIGN_SYSTEM.md`  
> **Language Policy**: 100% technical English across all lesson folders, visuals, notebooks, solutions, and review cards.

---

## 1. Directory Layout & File Inventory

Every lesson lives in its own folder under `/Users/angeld/DailyOS-Data/learning/lessons/` using the canonical naming pattern:

```text
/Users/angeld/DailyOS-Data/learning/lessons/<ID>-<slug>/
├── outline.md          # Pre-authoring script (mandatory for B1 & A1 or style changes; optional later)
├── meta.json           # Machine-readable manifest for the dynamic loader
├── lesson.md           # Main lesson text (Markdown + KaTeX + ::visual[...] + callouts)
├── visuals.json        # Declarative interactive web visuals (7 supported kinds)
├── exercises.ipynb     # Standard nbformat 4 notebook (Colab-compatible, blank exercise cells)
├── solutions.md        # Complete worked solutions (gated behind reveal-after-attempt)
└── review.json         # Spaced repetition cards (1 / 3 / 7 / 14 days) + 3-sentence prompt
```

**Canonical Folder Examples**:
- `B1-workflow-notebooks/` (`studyOrder: 1`)
- `A1-functions-graphs-slope/` (`studyOrder: 2`)
- `B2-python-essentials-review/` (`studyOrder: 3`)
- `A2-vectors-geometry-norm-dot-cosine/` (`studyOrder: 4`)

**Role Split**:
- **IOAI Preparation Agent**: Authors `outline.md`, `meta.json`, `lesson.md`, `visuals.json`, `exercises.ipynb`, `solutions.md`, and `review.json` in `/Users/angeld/DailyOS-Data/learning/lessons/`.
- **Master Orchestrator & Subagents (`WebProyect`)**:
  - `dailyos-storage-architect`: Implements the dynamic filesystem endpoints in `server/fsBridge.ts` and disk persistence in `~/DailyOS-Data/learning/`.
  - `dailyos-dataviz-lab`: Implements the KaTeX renderer, the 7 declarative visual renderers for `visuals.json`, and any exceptional `"custom"` React visual components.
  - `dailyos-frontend-builder`: Implements `#/learning` catalog (10 tracks / 81 lessons), lesson workspace, interactive Mastery Check, reveal-after-attempt gate, and spaced-review scheduler UI.
  - `dailyos-qa-auditor`: Audits both platform code and lesson folders against this specification and `lesson-authoring/SKILL.md`.

---

## 2. `outline.md` — Pre-Authoring Script

`outline.md` is **mandatory before drafting the first two lessons (`B1` and `A1`)**—both require Angel's sign-off to lock editorial style—and whenever a track introduces a major shift in format. For subsequent lessons in an established style, `outline.md` is optional.

### Required Sections in `outline.md`
1. **Lesson Identity & Category**: `id`, `title`, `track`, `studyOrder`, `category` (`T | P | B | M | H`), `source` (`S | C | M`), and `prerequisites`.
2. **Motivation Hook**: Concrete real-world problem and explicit mapping to where this topic appears in IOAI tasks.
3. **Datasets & Provenance Plan**: Exact dataset(s) to be used (distinct from recent lessons), labeled `"Illustrative"` or `"Public"` with full citation/URL.
4. **Planned Interactive Visuals (`>= 2`)**: Exact `visualId`, `kind`, axes/variables, interactive controls (sliders/toggles), and pedagogical goal for each visual appearing before `3. Theory`.
5. **Section-by-Section Depth Blueprint**: Explicit plan for sections `1`–`7` calibrated by category:
   - `T / B`: Full derivations, boundary/edge cases, mathematical *why*, from-scratch NumPy/Python implementation, then library usage.
   - `P`: When to use, API/parameters, interpreting outputs, common failure modes, visual behavior (still a thorough, book-grade lesson).
   - `M`: Only the mathematical tools needed by downstream ML/DL topics, grounded in visual intuition.
   - `H`: Timed competition habits, reusable templates, documentation-first workflows.
6. **Planned Exercises (`exercises.ipynb` & `solutions.md`)**: Numbered list of exercises separating `from-scratch` tasks (for `T/B`) and `matplotlib` / `plotly` plotting tasks.
7. **Time Estimate**: `estimatedReadingMinutes` (target `45–90`) and `estimatedPracticeMinutes` (target `120–240`).

---

## 3. `meta.json` — Dynamic Loader Manifest

Every lesson folder **must** contain a valid `meta.json` file conforming to `schemaVersion: 1`.

### Schema Definition
| Field | Type | Required | Description |
|---|---|---|---|
| `schemaVersion` | `1` | Yes | Format version (literal integer `1`). |
| `id` | `string` | Yes | Lesson ID matching `CURRICULUM.md` (`^[A-J][0-9]+$`, e.g., `"B1"`, `"A1"`). |
| `slug` | `string` | Yes | Lowercase kebab-case slug matching folder suffix (`<ID>-<slug>`). |
| `title` | `string` | Yes | Full lesson title in English. |
| `track` | `"A" \| "B" \| "C" \| "D" \| "E" \| "F" \| "G" \| "H" \| "I" \| "J"` | Yes | Curriculum track letter. |
| `trackTitle` | `string` | Yes | Track title matching `CURRICULUM.md` (e.g., `"Python for data"`). |
| `studyOrder` | `number` | Yes | Integer `1..81` following the dependency order in `CURRICULUM.md` (`B1=1`, `A1=2`, `B2=3`, `A2=4`, ...). |
| `category` | `"T" \| "P" \| "B" \| "M" \| "H"` | Yes | Syllabus depth category (`Theory`, `Practice`, `Both`, `Math support`, `Contest skills`). |
| `source` | `"S" \| "C" \| "M"` | Yes | Origin (`Syllabus`, `Course-only`, `Math support`). |
| `status` | `"outline" \| "draft" \| "ready"` | Yes | Lifecycle state. Only `"ready"` lessons appear as active/playable in `#/learning`. |
| `prerequisites` | `string[]` | Yes | Ordered array of prerequisite lesson IDs (e.g., `["B1"]`). Empty `[]` for `B1`. |
| `estimatedReadingMinutes` | `number` | Yes | Expected reading + visual exploration time (typically `45`–`90`). |
| `estimatedPracticeMinutes` | `number` | Yes | Expected notebook + review practice time (typically `120`–`240`). |
| `datasets` | `DatasetRef[]` | Yes | Non-empty array of `{ id, label, provenance: "Illustrative" \| "Public", sourceUrl }`. |
| `objectives` | `string[]` | Yes | Concrete, measurable learning outcomes. |
| `syllabusTags` | `string[]` | Yes | Short uppercase/kebab tags displayed on track cards and detail headers. |
| `hasNotebook` | `boolean` | Yes | `true` when `exercises.ipynb` is present and valid; `false` only if purely non-notebook (rare). |
| `visualIds` | `string[]` | Yes | Ordered IDs matching `visuals.json` and `::visual[...]` directives in `lesson.md`. |

### Valid `meta.json` Example
```json
{
  "schemaVersion": 1,
  "id": "A1",
  "slug": "functions-graphs-slope",
  "title": "Functions, graphs and slope",
  "track": "A",
  "trackTitle": "Math foundations",
  "studyOrder": 2,
  "category": "M",
  "source": "M",
  "status": "ready",
  "prerequisites": ["B1"],
  "estimatedReadingMinutes": 60,
  "estimatedPracticeMinutes": 150,
  "datasets": [
    {
      "id": "thermal-clock-power",
      "label": "Illustrative CPU clock frequency (GHz) vs. package power draw (W) observations",
      "provenance": "Illustrative",
      "sourceUrl": null
    }
  ],
  "objectives": [
    "Interpret functions geometrically as input-to-output mappings on labeled coordinate axes.",
    "Distinguish average rate of change (secant slope) from local linear sensitivity.",
    "Fit and evaluate a candidate linear model y_hat = m*x + b via vertical residuals."
  ],
  "syllabusTags": ["FUNCTIONS", "RATE OF CHANGE", "LINEAR FIT", "MATPLOTLIB", "PLOTLY"],
  "hasNotebook": true,
  "visualIds": ["secant-vs-linear-fit", "residual-sensitivity"]
}
```

---

## 4. `lesson.md` — Main Lesson Document

`lesson.md` provides a clean, university-textbook reading flow (no blocking popups mid-reading) paired with declarative visuals, KaTeX mathematics, Field-Guide callouts, and a regulated end-of-lesson check.

### 4.1 Mandatory 7-Section Structure
Sections **must** appear in this exact top-level `##` order:

1. `## 1. Motivation` — Real-world problem + explicit connection to where the concept appears in IOAI tasks.
2. `## 2. Visual Intuition` — Concrete observations on labeled axes before formal notation. **Must contain at least 2 `::visual[<visual-id>]` directives before `## 3. Theory`.**
3. `## 3. Theory` — Definitions, geometric/statistical reasoning, and derivations calibrated to `category` (`T/B` full proofs + edge cases; `P` operational behavior, parameters, failure modes; `M` downstream ML-required math). Do not re-teach basic algebra.
4. `## 4. Worked Examples` — **At least 2** complete worked examples solved step-by-step by hand with small, tractable numbers.
5. `## 5. Code & Plotting` — Implementation and visualization in Python:
   - For `T` and `B`: **from-scratch Python/NumPy implementation first**, followed by standard library usage (`scikit-learn`, `PyTorch`, etc.).
   - Explicit `matplotlib` and `plotly` examples/tasks wherever plotting applies.
   - Respect Angel's skill sequence (`B1 -> A1 -> B2 -> A2 -> A3 -> B3...`): do not assume NumPy/pandas prior to `B3`/`B6`.
6. `## 6. Common Mistakes & Contest Traps` — Subtle conceptual bugs, numerical edge cases, data leakage traps, and IOAI contest pitfalls.
7. `## 7. Mastery Check` — Exactly **5 check questions** (single-choice or short-answer with immediate verification metadata) + the **`Explain it in 3 sentences`** closing prompt.

### 4.2 Mathematics (KaTeX)
- **Inline math**: `$ ... $` (e.g., `$\hat{y}_i = m x_i + b$`).
- **Display math**: `$$ ... $$` on its own lines with blank lines before and after.
- Use standard LaTeX macros supported by KaTeX (`\frac`, `\sum`, `\nabla`, `\mathbf`, `\mathbb`, `\operatorname`, `\begin{aligned}...\end{aligned}`). Avoid custom `\newcommand` definitions.

### 4.3 Embedding Interactive Visuals
Place a visual directive on its own isolated line:

```markdown
::visual[secant-vs-linear-fit]
```

**Rules**:
- Every `<visual-id>` referenced in `lesson.md` **must** exist in both `visuals.json` and `meta.json > visualIds`.
- At least **2** `::visual[...]` directives **must** appear before `## 3. Theory` (typically inside `## 2. Visual Intuition`).
- Additional `::visual[...]` directives may appear in `## 3. Theory`, `## 4. Worked Examples`, or `solutions.md`.

### 4.4 Standard Callouts (Aligned with `DESIGN_SYSTEM.md`)
Use GitHub-style alert callouts rendered by DailyOS as `border-left: 2px solid var(--accent)` architectural callout panels:

| Callout Tag | Header Label in UI | Purpose |
|---|---|---|
| `> [!INTUITION]` | `GEOMETRIC INTUITION` | Visual or physical mental model explaining *why* a result holds. |
| `> [!DEFINITION]` | `DEFINITION` | Formal mathematical or algorithmic definition / key theorem. |
| `> [!MISTAKE]` | `COMMON TRAP` | Frequent conceptual misconception or numerical pitfall. |
| `> [!IOAI]` | `IOAI CONTEXT` | How the concept manifests in IOAI tasks, constraints, or contest tradeoffs. |
| `> [!PREDICT]` | `PAUSE & PREDICT` | Visible exercise, question, or code snippet placed directly above `<details><summary>Reveal Answer</summary>`. |

**Pause & Predict Rule** (maximum **1–2** per lesson):
- The **exercise / question / code snippet MUST remain always visible** above the toggle using `> [!PREDICT]`, followed immediately by `<details><summary>Reveal Answer</summary>...</details>`.
- **ONLY the answer goes inside `<details>`**. Never hide the exercise, question, or code snippet itself inside `<details>`.

```markdown
> [!PREDICT]
> What happens to the vertical residuals when slope $m$ doubles on $\hat{y} = mx + b$?

<details>
<summary>Reveal Answer</summary>

Doubling $m$ pivots the line around $(0, b)$, increasing $|\hat{y}_i - y_i|$ wherever the original slope already overshot $y_i$.
</details>
```

**Native Notebook Checkpoints** (`sections 2–5` interleaved practice):
- Blockquotes starting with `> **▶ Notebook Checkpoint N (...) — Title**` are officially supported native checkpoint blocks.
- The DailyOS Monochrome Lesson Reader renders them as dedicated `.lesson-checkpoint` cards with an inline `Download .ipynb` button so learners can launch or download the lesson notebook right at the checkpoint.

```markdown
> **▶ Notebook Checkpoint 1 (5 min) — Run & Observe Residuals**
> Open `exercises.ipynb` and run Cell 2 to inspect how changing `m` shifts each vertical residual.
```

### 4.5 Mastery Check Format (`## 7. Mastery Check`)
To enable interactive immediate feedback in `#/learning`, Section 7 uses a deterministic fenced block (`:::check` ... `:::`) for the **5** check questions, followed by the 3-sentence prompt:

```markdown
## 7. Mastery Check

:::check
- id: q1
  kind: single-choice
  prompt: "If vertical residuals at x = 2 and x = 4 are +3 and -3 respectively, what is the MSE over these two points?"
  options:
    - "0.0"
    - "3.0"
    - "9.0"
    - "18.0"
  answer: "9.0"
  explanation: "MSE squares each residual before averaging: (3^2 + (-3)^2) / 2 = 18 / 2 = 9.0."
:::

### Explain It in 3 Sentences
> Summarize in **three crisp sentences** (1) what this concept measures or computes, (2) why it matters geometrically or algorithmically, and (3) one pitfall you must watch for in practice.
```

For `kind: short-answer`, omit `options` and provide `answer` (canonical expected string or numeric tolerance note) plus `explanation`.

---

## 5. `visuals.json` — Declarative Interactive Visuals Schema

`visuals.json` allows the IOAI Preparation Agent to author rich interactive web visuals for all 81 lessons declaratively, without writing custom React code per lesson.

### 5.1 Top-Level Structure
```json
{
  "schemaVersion": 1,
  "visuals": [
    { ... }
  ]
}
```

### 5.2 Common Required Fields (Every Visual)
| Field | Type | Required | Description |
|---|---|---|---|
| `id` | `string` | Yes | Unique kebab-case identifier matching `meta.json > visualIds` and `::visual[id]`. |
| `title` | `string` | Yes | Short panel header title (rendered in `■ <TITLE>` style). |
| `caption` | `string` | Yes | Explanatory caption connecting the geometry/diagram to the lesson concept. |
| `datasetRef` | `string` | Yes | Must match a `datasets[].id` entry in `meta.json` so the UI displays the `ILLUSTRATIVE` or `PUBLIC` provenance badge automatically. |
| `kind` | `VisualKind` | Yes | One of the 7 supported kinds below. |
| `axes` / `config` | `object` | Yes* | Coordinate bounds, axis labels, grid toggles, or layout config (*depends on `kind`). |
| `series` / `nodes` | `array` | Yes* | Data series, vectors, matrices, distributions, or graph nodes/edges (*depends on `kind`). |
| `controls` | `ControlDef[]` | No | Optional interactive sliders/toggles: `{ "param": string, "label": string, "type"?: "slider" \| "toggle", "min"?: number, "max"?: number, "step"?: number, "default": number \| boolean }`. |

All renderers automatically apply **Field-Guide Technical Minimalism** (`#0d100f` panel, `#2b332f` axes/ticks, `#7d8681` labels, `#63c195` primary accent, `#cf6a6a` error/loss/negative delta, `#cca45a` secondary/warning, `1px`/`1.5px` strokes, zero glow/shadow).

### 5.3 The 7 Supported `kind` Primitives

1. **`"coordinate-plot"`**
   - 2D Cartesian axes (`axes: { xLabel, yLabel, xDomain: [min, max], yDomain: [min, max], showGrid?: boolean }`).
   - `series`: array of layers with `type`: `"scatter"`, `"line"`, `"curve"` (sampled `[x, y][]` or declarative expression referencing `controls` parameters), `"secant"`, `"tangent"`, `"residuals"` (vertical error segments from points to a line/curve), or `"annotation"`.
2. **`"vector-space"`**
   - 2D vector space (`axes: { xDomain, yDomain, showBasisGrid?: boolean }`).
   - `vectors`: `[{ id, label, x, y, colorToken?: "accent" | "warn" | "neg" | "secondary" }]`, optional `matrix` (`[[a, b], [c, d]]` transforming the unit grid), `projectionTarget` (dot-product projection), and `showAngleArc?: boolean` (`θ`).
3. **`"distribution"`**
   - 1D probability/statistics axes (`axes: { xLabel, yLabel, xDomain, yDomain }`).
   - `series`: `"pdf"`, `"pmf"`, `"cdf"`, or `"histogram"`, optional `markers` (`mean`, `std` bands, `zScore` vertical callout), parameterizable via `controls` (e.g., `mu`, `sigma`, `p`, `k`).
4. **`"heatmap-matrix"`**
   - Numeric 2D grid (`config: { rowLabels, colLabels, colorScale?: "sage" | "diverging", showValues?: boolean, valueFormat?: string }`).
   - `matrix`: `number[][]` (confusion matrices, attention weights, correlation matrices, convolution kernels).
5. **`"loss-landscape"`**
   - 1D loss curve or 2D contour plot (`config: { mode: "1d" | "2d", xLabel, yLabel, zLabel?, xDomain, yDomain }`).
   - `surface`: analytical or sampled grid values + `trajectory`: gradient descent optimizer path controlled dynamically by `controls` (e.g., `learningRate`, `steps`, `startX`).
6. **`"diagram-flow"`**
   - Directed graphs, ML pipelines, neural architectures, MDPs, or tool workflows (`config: { direction: "LR" | "TD", showEdgeLabels?: boolean }`).
   - `nodes`: `[{ id, label, sublabel?, group?, tone?: "default" | "accent" | "warn" }]`.
   - `edges`: `[{ from, to, label?, style?: "solid" | "dashed" }]`.
7. **`"custom"`** *(Exceptional Escape Hatch)*
   - Payload: `{ "component": "<RegisteredComponentName>", "props": { ... } }`.
   - Use **only** when none of primitives `1`–`6` can express the visualization cleanly.
   - **Mandatory Handoff**: Whenever a lesson introduces a new `"custom"` component name, the IOAI Preparation Agent **must** append a note in `/Users/angeld/DailyOS-Data/_control/HANDOFF_INBOX.md` requesting `dailyos-dataviz-lab` to implement and register `<RegisteredComponentName>`.

### 5.4 Valid `visuals.json` Examples

#### Example A — `"coordinate-plot"`
```json
{
  "schemaVersion": 1,
  "visuals": [
    {
      "id": "secant-vs-linear-fit",
      "title": "LINEAR FIT & VERTICAL RESIDUALS",
      "caption": "Adjust slope m and intercept b to minimize vertical residuals between CPU clock frequency and measured power draw.",
      "datasetRef": "thermal-clock-power",
      "kind": "coordinate-plot",
      "axes": {
        "xLabel": "CPU Clock (GHz)",
        "yLabel": "Package Power (W)",
        "xDomain": [1.0, 3.8],
        "yDomain": [8.0, 40.0],
        "showGrid": true
      },
      "controls": [
        { "param": "m", "label": "Slope (m)", "type": "slider", "min": 4, "max": 18, "step": 0.5, "default": 12.0 },
        { "param": "b", "label": "Intercept (b)", "type": "slider", "min": -12, "max": 8, "step": 0.5, "default": -4.8 }
      ],
      "series": [
        {
          "id": "observations",
          "type": "scatter",
          "label": "Measured Points",
          "colorToken": "text",
          "points": [[1.4, 12.0], [1.8, 16.5], [2.2, 21.0], [2.6, 26.5], [3.0, 31.0], [3.4, 36.0]]
        },
        {
          "id": "candidate-line",
          "type": "line",
          "label": "y_hat = m*x + b",
          "colorToken": "accent",
          "expression": "m * x + b"
        },
        {
          "id": "residual-segments",
          "type": "residuals",
          "label": "Vertical Residuals",
          "colorToken": "neg",
          "targetSeriesId": "observations",
          "modelSeriesId": "candidate-line"
        }
      ]
    }
  ]
}
```

#### Example B — `"diagram-flow"` (for Track B / Pipeline / MDP Lessons)
```json
{
  "schemaVersion": 1,
  "visuals": [
    {
      "id": "notebook-execution-loop",
      "title": "NOTEBOOK EXECUTION & ENVIRONMENT FLOW",
      "caption": "How local VS Code editing, Jupyter kernel state, and Google Colab GPU runtimes relate to persistent files on disk.",
      "datasetRef": "workflow-env-diagram",
      "kind": "diagram-flow",
      "config": {
        "direction": "LR",
        "showEdgeLabels": true
      },
      "nodes": [
        { "id": "ipynb", "label": ".ipynb JSON", "sublabel": "Cells + Outputs", "tone": "default" },
        { "id": "kernel", "label": "Python Kernel", "sublabel": "RAM State", "tone": "accent" },
        { "id": "gpu", "label": "Runtime Hardware", "sublabel": "Local CPU / Colab T4", "tone": "default" },
        { "id": "disk", "label": "Saved Artifacts", "sublabel": "Drive / DailyOS-Data", "tone": "warn" }
      ],
      "edges": [
        { "from": "ipynb", "to": "kernel", "label": "Execute Cell", "style": "solid" },
        { "from": "kernel", "to": "gpu", "label": "Tensor / Compute", "style": "solid" },
        { "from": "kernel", "to": "ipynb", "label": "Cell Outputs", "style": "dashed" },
        { "from": "ipynb", "to": "disk", "label": "Checkpoint", "style": "solid" }
      ]
    }
  ]
}
```

---

## 6. `exercises.ipynb` — Practice Notebook

- **Format**: Valid JSON conforming to Jupyter **`nbformat: 4`** (`nbformat_minor: 5`), 100% compatible with Google Colab and local Jupyter/VS Code.
- **Structure**:
  1. Title & setup Markdown cell stating the dataset provenance (`Illustrative` or `Public` source) and learning objectives.
  2. Alternating Markdown prompt cells (`### Exercise 1: ...`) and **genuinely blank** code exercise cells.
  3. Blank exercise cells may contain only clear `# TODO:` instructions, function signatures/docstrings, `# YOUR CODE HERE`, and `raise NotImplementedError()`.
  4. Include explicit `matplotlib` (`matplotlib.pyplot`) and `plotly` (`plotly.graph_objects` / `plotly.express`) plotting exercises wherever visualization applies.
- **Strict Rules**:
  - **Zero pre-filled solutions** in `exercises.ipynb`.
  - **Zero IOAI course gradable problems** (Core, Deep-ML, Advanced contest, long competitions). All exercises are original.
  - Self-contained data generation or direct loading of clean public/illustrative data so the notebook runs smoothly in Google Colab without hidden local dependencies.

---

## 7. `solutions.md` — Reveal-After-Attempt Solutions

`solutions.md` is served only on demand and displayed in `#/learning` **after** the learner records an attempt confirmation (`reveal-after-attempt`).

### Required Structure
- Paired `## Exercise 1`, `## Exercise 2`, ... headings matching `exercises.ipynb` one-to-one.
- Each exercise section includes:
  1. **Mathematical Derivation / Reasoning** (KaTeX `$ ... $` / `$$ ... $$`).
  2. **Reference Python Implementation** (fenced `python` code block, from-scratch first for `T/B`, clean `matplotlib`/`plotly` code).
  3. **Expected Output & Plot Geometry** (explicit numerical expectations and visual verification checklist; may embed `::visual[<visual-id>]`).

---

## 8. `review.json` — Spaced Review & Closing Reflection

`review.json` powers the regulated lesson closing and automatic scheduling at **1, 3, 7, and 14 days**.

### Schema Definition
```json
{
  "schemaVersion": 1,
  "lessonId": "A1",
  "intervalsDays": [1, 3, 7, 14],
  "explainInThreeSentencesPrompt": "In three sentences, explain what slope measures on a plot, why minimizing vertical residuals motivates linear fitting, and one trap when extrapolating beyond observed data.",
  "cards": [
    {
      "id": "A1-c1",
      "type": "conceptual",
      "prompt": "Why does a vertical line have an undefined slope?",
      "answer": "Delta x equals zero, so rise-over-run (Delta y / Delta x) divides by zero; x changes by 0 while y changes arbitrarily.",
      "hint": "Look at the denominator of m = (y2 - y1) / (x2 - x1)."
    }
  ]
}
```

### Validation Rules
- `schemaVersion`: must be `1`.
- `lessonId`: must match `meta.json > id`.
- `intervalsDays`: must be `[1, 3, 7, 14]`.
- `explainInThreeSentencesPrompt`: non-empty string saved alongside Angel's 3-sentence summary in `DailyOS-Data/` upon lesson completion.
- `cards`: **minimum 6 cards**, spanning varied `type` values from:
  - `"conceptual"`
  - `"calculation"`
  - `"code-trace"`
  - `"plot-reading"`
  - `"trap"`

---

## 9. Dynamic Loader API Contract (`server/fsBridge.ts`)

`dailyos-storage-architect` exposes these read-only curriculum/lesson endpoints in `server/fsBridge.ts` (bound to `127.0.0.1`, zero path traversal):

### `GET /api/learning/curriculum`
- Reads `/Users/angeld/DailyOS-Data/learning/CURRICULUM.md` (and/or derived parsed track/order index).
- **Response (`200 OK`)**:
```json
{
  "totalLessons": 81,
  "tracks": [
    { "id": "A", "title": "Math foundations", "lessonCount": 14 }
  ],
  "studyOrder": ["B1", "A1", "B2", "A2"],
  "rawMarkdown": "..."
}
```

### `GET /api/learning/lessons`
- Scans `/Users/angeld/DailyOS-Data/learning/lessons/*`, reads each folder's `meta.json`, validates schema/ID, and sorts by `studyOrder` ascending.
- **Response (`200 OK`)**:
```json
{
  "lessons": [
    {
      "folder": "B1-workflow-notebooks",
      "meta": { "schemaVersion": 1, "id": "B1", "status": "ready", ... }
    }
  ]
}
```
- Folders lacking a valid `meta.json` are skipped with a server warning rather than crashing the catalog.

### `GET /api/learning/lessons/:id`
- Validates `:id` against `^[A-J][0-9]+$` (returns `400` on invalid syntax, `404` if not found).
- Resolves the unique folder `<ID>-<slug>` inside `~/DailyOS-Data/learning/lessons/`.
- **Response (`200 OK`)**:
```json
{
  "folder": "A1-functions-graphs-slope",
  "meta": { ... },
  "lessonMarkdown": "...",
  "visuals": { "schemaVersion": 1, "visuals": [ ... ] },
  "solutionsMarkdown": "...",
  "review": { "schemaVersion": 1, "lessonId": "A1", ... },
  "hasOutline": true
}
```
- Note: The frontend **must not** display `solutionsMarkdown` until the user satisfies the reveal-after-attempt confirmation gate.

### `GET /api/learning/lessons/:id/notebook`
- Validates `:id` against `^[A-J][0-9]+$`.
- Streams `<ID>-<slug>/exercises.ipynb` with headers:
  - `Content-Type: application/x-ipynb+json; charset=utf-8`
  - `Content-Disposition: attachment; filename="<ID>-<slug>-exercises.ipynb"`
  - `Cache-Control: no-store`

### User Progress & Spaced Review Persistence (`~/DailyOS-Data/learning/progress.json`)
- Continues using the local filesystem API (`/api/files/learning-progress`, never `localStorage`) extended to store per-lesson status (`not_started | in_progress | completed`), attempt confirmation timestamps (`attemptConfirmedAt`), Angel's 3-sentence reflection (`threeSentenceSummary`), mastery check scores, and scheduled spaced-review due dates (`1, 3, 7, 14` days from completion).
