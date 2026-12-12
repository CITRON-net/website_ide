# Signal sweep · IDE-01 design study

Try one beginner C17 exercise in an alternative workspace. This is a review build. The regular entry, toolchain, dependencies and release settings stay in place. The name Kip and the companion's appearance are provisional.

## Try it locally

Use the Node.js and pnpm versions in the [setup guide](../../README.md). From the repository root, build the regular IDE first so the verified toolchain is available. The final command uses Python 3 to serve only the study on the loopback interface.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @klisson/ide exec vite build --mode studio
python3 -m http.server 4182 --bind 127.0.0.1 --directory apps/ide/dist/studio
```

Open [studio.html](http://127.0.0.1:4182/studio.html). A normal `pnpm build` cleans the output directory. Repeat the mode-specific build afterwards if needed.

## Five minutes with a learner

1. Read the brief and inspect `input.txt`. Before running, ask how many readings qualify. The initial result is explicitly labelled as an example.
2. Run with the toolbar or Ctrl+Enter. A successful process can still give the wrong answer. Compare the output with the visible check.
3. Ask for one clue. Try the trace before asking for the next. Watch when the line and expression become visible. The editor keeps its contents and the learner writes the change.
4. Edit either file. The result belongs to the previous version and the marks disappear. Re-run. A changed program with the same wrong answer gets a general question because the original cause may have changed.
5. Turn off coaching, introduce a syntax error and run again. Check that compiler diagnostics still work. Try the French labels, light theme, focus mode and Ctrl+K. Download `main.c` with Ctrl+S before closing.

## Scope of the experiment

- The language sample uses MIT-0. The Klisson emblem is the [organization asset](https://github.com/Klisson-net/.github/blob/main/profile/assets/klisson-logo.png) and stays reserved.
- `src/studio/lesson.ts` separates a sample check from a small set of reviewed clue choices. The starter has a known boundary case. Other programs get general questions or a location from the first recognized Clang error. No model, account, analytics, remote provider or automatic change is involved.
- `src/studio/run.ts` uses the real browser runtime, one C17 translation unit and input prepared before execution. The study shows final output with a 16 KiB limit per stream and requests Stop after five seconds of execution. This is a UI guard, separate from runtime resource enforcement.
- The editor is a text area with a syntax layer. It demonstrates placement, keyboard access and highlights. Drafts live in memory. An exported C file excludes input. There is no workspace persistence, interactive terminal, multi-file build, C++ profile or claimed exercise mastery.
- `pnpm test` includes the study's lesson tests. Review the optional entry explicitly when changing this experiment. The ordinary browser suite exercises the regular IDE.
