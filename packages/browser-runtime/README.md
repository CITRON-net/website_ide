# @klisson/browser-runtime

The browser execution target: it builds one C file as strict ISO C17 with the [verified toolchain bundle](../toolchain/README.md) and runs the program, all inside the browser. The browser IDE (`apps/ide`) uses it for its Run button.

**Status: WEB-06.** One file, `main.c`, in C17, with no input yet. A run can be stopped at any stage, and stopping it ends the busy worker. See [Limits](#limits).

In the [package map](https://github.com/Klisson-net/desktop-ide/blob/main/docs/repositories-and-packages.md#shared-package-map), this is a browser adapter: the browser compiler and WASI worker behind the portable "compiler and runtime" interfaces. Those interfaces (an immutable source snapshot, starting and stopping a run, bounded streams and results) do not exist yet; CORE-03, CORE-05 and CORE-06 define them, and this package will implement them.

## How a run works

```mermaid
sequenceDiagram
    participant Page as Page (BrowserRuntime)
    participant Compiler as Compiler worker (kept)
    participant Runner as Runner worker (one per run)
    Page->>Compiler: build: run ID, source bytes
    Compiler-->>Page: progress, starting, compiling
    Compiler-->>Page: built (messages, program) or build-failed
    Page->>Runner: run: run ID, program
    Runner-->>Page: ran: exit code or trap, output
    Page->>Runner: terminate
```

1. The page calls `run(source, onStage)` with the bytes of `main.c`. The IDE passes a copy, so edits made during the run do not change what is built.
2. The **compiler worker** starts with the first run and stays for the next ones. Its first build loads the pinned bundle as WEB-02 to WEB-04 do: every file comes from the browser cache or the network and is checked against the pinned manifest before use. Then it activates the bundle, after which the worker can fetch only the verified files, and compiles the compiler's WebAssembly once. Each build compiles and links `main.c` with the [build profile](#build-profile) below. This worker never runs a program.
3. A new **runner worker** runs each program and is terminated afterwards, so the program's memory goes with it. The program gets its name, `main`, as its only argument, no environment variables, an empty standard input and no files. Only the `wasi_snapshot_preview1` functions are offered: a program that imports anything else fails to start. Standard output and standard error are kept apart, in the order the program wrote them.
4. Messages carry the run's ID, and the page ignores a message from an earlier run.

All the work happens in the two workers, so the page's main thread stays free: the editor keeps taking keys while the compiler downloads, starts and compiles and while a program runs (WEB-06, measured in the [browser tests](#tests)).

## Stopping a run

`run` takes an `AbortSignal`. Aborting it stops the run at whatever stage it is in, and `run` resolves at once with a `stopped` outcome that names the stage. Neither clang nor a WebAssembly program can be interrupted from inside, so stopping **terminates the busy worker**, which ends its thread and releases its memory:

| Stopped while                          | What happens                                                                                                                                                                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The toolchain downloads or is checked  | The compiler worker is terminated. The next run starts a new one; files already verified and saved in the browser cache are not downloaded again, the file in progress is.                                                                  |
| The compiler starts, or clang compiles | The compiler worker is terminated, with the compiler's memory. The next run starts a new one, which takes the toolchain from the browser cache and prepares it again (a few seconds).                                                       |
| The program runs                       | The program's runner worker is terminated, with the program's memory. The compiler worker is kept, so the next run starts straight away. The build's warnings are kept in the outcome; the program's output is not (see [Limits](#limits)). |

After a phase ends, normally or stopped, the runtime removes its handlers from the worker, so a kept compiler worker holds no reference to an earlier run and its callbacks. `dispose()` stops the current run, if any, and ends the compiler worker too; the IDE calls it when the workspace closes.

## Build profile

`src/profile.ts` holds the only profile until CORE-02 defines the profile model. A project supplies source bytes, never compiler options (F-10 threat model).

| Argument                    | Why                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `--target=wasm32-wasip1`    | The bundle's only target: WebAssembly with WASI preview 1 and wasi-libc                                    |
| `-std=c17`                  | ISO C17, never Clang's default GNU dialect                                                                 |
| `-pedantic-errors`          | Anything outside ISO C17, such as a GNU extension, is an error, so the standard means something            |
| `-Wall`, `-Wextra`          | Common mistakes are reported as warnings                                                                   |
| `-O0`                       | The quickest build, and code that runs as written                                                          |
| `-fno-color-diagnostics`    | Plain text messages                                                                                        |
| `-Wl,--stack-first`         | The stack sits below the program's data, so a stack overflow traps instead of overwriting global variables |
| `-Wl,-z,stack-size=1048576` | 1 MiB of stack instead of the linker's default 64 KiB                                                      |

## How a run ends

| Outcome            | When                                                                          | What it carries                                                          |
| ------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `exited`           | `main` returned or the program called `exit`                                  | Exit code, compiler warnings, output                                     |
| `runtime-failure`  | A WebAssembly trap, such as `abort()`, a division by zero or a stack overflow | The browser's error message, warnings, output so far                     |
| `build-failed`     | The compiler or the linker reported an error; nothing ran                     | Compiler messages                                                        |
| `stopped`          | The run was stopped through its signal, or by `dispose()`                     | The stage it was in (`during`); the build's warnings if the program ran  |
| `toolchain-failed` | The bundle could not be downloaded or failed verification                     | The loader's error code, file, message and whether trying again may help |
| `failed`           | The runtime itself failed, for example a worker that stopped                  | A message                                                                |

The trap message is the browser's own and differs between engines: for `abort()`, Chromium says `RuntimeError: unreachable`, Firefox `RuntimeError: unreachable executed` and WebKit `RuntimeError: Unreachable code should not be executed (evaluating '…')`.

## Using it

```ts
import { BrowserRuntime } from "@klisson/browser-runtime";

const runtime = new BrowserRuntime({ bundleBaseUrl: new URL("/toolchain/", location.href).href });
const stop = new AbortController(); // stop.abort() stops the run at any stage
const outcome = await runtime.run(new TextEncoder().encode(source), {
  signal: stop.signal,
  onStage: (stage) => {
    // "toolchain" (with download progress), "starting", "compiling", "running"
  },
});
runtime.dispose(); // when the page no longer needs the compiler: also stops a run
```

The app must serve the bundle and build the workers with the toolchain's Vite plugins, as `apps/ide/vite.config.ts` does: `toolchainBundle()` serves the pinned bundle under `toolchain/<bundle ID>/`, `yowaspAssets()` must also run in `worker.plugins`, and `@yowasp/clang` must be left out of `optimizeDeps`. See the [toolchain README](../toolchain/README.md#using-a-bundle).

`buildC17` and `runProgram` also work on their own, in any thread or in Node.js, which is how the unit tests use them.

## Tests

| Where                            | What                                                                                                                                                                                                                                                                     |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `test/profile.test.ts`           | The exact clang arguments                                                                                                                                                                                                                                                |
| `test/build.test.ts`             | The fixture builds cleanly; errors, warnings and link errors come back as text; strict C17; source bytes kept as given                                                                                                                                                   |
| `test/run.test.ts`               | The fixture's outcome; exit codes; the order of the two streams; UTF-8 output; traps keep earlier output; foreign imports refused                                                                                                                                        |
| `test/client.test.ts`            | The page side with scripted workers: stages, run IDs, a kept compiler, one runner per run, failures; stopping at each stage, which worker ends, handlers removed, `dispose`                                                                                              |
| `apps/ide/e2e/run.e2e.ts`        | The fixture and the other outcomes in the built IDE, in each browser                                                                                                                                                                                                     |
| `apps/ide/e2e/responsive.e2e.ts` | WEB-06 in each browser: typing during the first download and build, a long build and a program that never ends, with the page's longest main-thread pause measured; Stop while downloading, compiling and running, and the browser reporting the stopped worker as ended |

The unit tests run in Node.js with the npm copy of `@yowasp/clang`, the same compiler as the bundle: `pnpm --filter @klisson/browser-runtime test`.

A fixture is a folder in `fixtures/` with a source file and `expected.json`, the outcome a build and run must give. `@klisson/browser-runtime/fixtures` reads them for both the unit tests and the browser tests (Node.js only). `c17-hello` is the WEB-05 acceptance fixture; CORE-07 defines the reviewed, portable fixture set.

## Limits

- **One C17 file.** Other standards and profiles are CORE-02, several files WEB-10, C++ WEB-11.
- **No input, and output at the end.** Standard input is empty, so reading gets end of file (WEB-07, WEB-14). The output is shown when the program ends, not as it is written.
- **Stop, but no timeout or limits yet (WEB-08).** A program that never ends runs until the person presses Stop. Time, memory and output limits, and stopping by itself, are WEB-08.
- **Output of a stopped program.** The runner sends the output when the program ends, so a stopped program's output is lost; WEB-07 streams it as it is written.
- **Stopping a build costs the compiler.** Stopping during the download or the build ends the compiler worker, so the next run prepares the compiler again. A finished run keeps it.
- **Capabilities.** The program's WASI imports, files and arguments are as described above, but checking imports before instantiation, virtual files and their limits are WEB-09, and adversarial isolation tests WEB-12.
- **Provisional contracts.** The outcomes are this package's own until CORE-05 defines the shared result, and run IDs are internal until CORE-06.
- **Memory.** The compiler worker keeps the compiler in memory for the page's lifetime; how much is not measured yet (WEB-12, WEB-13).
- **Browsers.** Tested with Playwright's Chromium 159, Firefox 159 and WebKit 27.2 on Linux. Branded Chrome and Edge, Safari on macOS and Firefox ESR are not tested here. In WebKit's ephemeral test contexts, which behave like private browsing, the cached compiler was gone after a reload, so a second visit downloaded it again.

## Licence

Part of the Klisson platform: AGPL-3.0-or-later, as the repository's [LICENSE](../../LICENSE).
