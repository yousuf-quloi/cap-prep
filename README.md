# Capgemini Exceller 2026–27 Prep Hub

An unofficial practice site. Static files only: no backend, no build step, no dependencies. Stages: Stage 1 (English Communication), Stage 2 (Technical & AI Literacy), Stage 3 (Debugging Lab), Stage 4 (AI-Assisted Coding) and Stage 5 (Cognitive & Behavioural). Full Exam Mode runs all five in 2 h 55 min.

## Run

```
python3 -m http.server 8000
```

Open http://localhost:8000. Opening `index.html` directly does not work, because browsers block modules and JSON on `file://`. To deploy, upload the folder to any static host; use https so the microphone works.

## Structure

- `data/manifest.json`: stages, sections, item counts, exam make-up
- `data/stage1/`: all Stage 1 content
- `data/stage2_questions.json`, `data/stage2/`: Stage 2 questions, notes and flashcards
- `data/stage3_debugging.json`, `data/stage3/`: debugging challenges and the strategy guide
- `data/stage4_coding.json`, `data/stage4/`: prompt tasks, AI audits, coding sets and the workflow guide
- `data/stage5/`: puzzle levels and profile statements
- `js/app.js`: router, navigation, theme, exam deadline
- `js/core/`: storage, progress, speech, DOM helpers
- `js/components/`: `Timer`, `scoreSummary` modal, `createMcqSet`, `practiceSet`, trace scratchpad
- `js/stages/stage1/`: one module per section, plus the exam
- `js/stages/stage2/`: notes, flashcards, topic drill, exam and its analytics
- `js/interp/`: an interpreter for small C++, Java and Python functions, used to run and trace debugging code in the page
- `js/stages/stage3/`: `engine.js` (diff, tests, scoring, trace comparison), workbench, exam
- `js/stages/stage4/`: prompt builder and its rule-based grader, AI audit, coding sets, timed set
- `js/stages/stage5/`: four games. Each has a pure `*-engine.js`; `games.js` runs them
- `js/views/full.js`, `js/views/study-report.js`: full simulation, clearance report and export
- `js/core/code-runner.js`: runs a task's tests through the interpreter

Check content after editing it: `node tools/validate.mjs`

## How a stage plugs in

`js/stages/<id>/index.js` exports `render(root, { stage, section, params })`, `startExam(stage)` and `finishExam(stage, reason)`. Sections, item counts and exam length live in `data/manifest.json`. A stage saves results through `js/core/store.js` and ends an exam with `showReport()` from `js/core/exam-flow.js`, which also moves a full simulation on.

## Data

Everything is under the `exceller-prep:v1` key in localStorage. Microphone recordings stay in memory and are lost when the tab closes.

## Limits of the code runner

`js/interp/` covers what short array, string, map, linked-list and recursion exercises need, not the whole of each language. Code outside that subset is reported as "not supported" and is not scored. A run stops after 150,000 steps.
