# WEB-01 experiment: Clang/LLD as WebAssembly in the browser

**Status.** Experiment evidence for checklist task **WEB-01 — Evaluate browser-runnable compiler and linker** in the [Klisson handbook](https://github.com/Klisson-net/project-info/blob/main/TODO.md). It is not a Klisson feature, an IDE or a supported profile. The founder decides whether WEB-01 is done.

**Result (2026-12-07).** In headless Chromium 158, Clang 21.1.4 and LLD (`wasm-ld`), both running as WebAssembly in a browser worker, compiled the two C17 translation units of [`fixtures/two-file-c17`](fixtures/two-file-c17) separately and linked them against wasi-libc. A separate, disposable worker then ran the program. Its output matched the expected text, which native GCC 13.3 (`-std=c17 -Wall -Wextra -pedantic`) also produces. All 9 browser checks below passed.

## What the page does

1. The page captures the three files (`main.c`, `greet.c`, `greet.h`) and the selected profile before anything else happens. The profile is a C standard (C89, C95, C99, C11, C17 by default, C23 or the C2y draft) and an optional strict ISO mode that adds `-pedantic-errors`. The worker rejects any other `-std` value.
2. **Compiler worker** (`src/compiler.worker.ts`): on first use it downloads and compiles the toolchain ([@yowasp/clang](https://www.npmjs.com/package/@yowasp/clang)), then runs one `clang -c` per `.c` file and one `clang` link step that drives `wasm-ld`. It keeps the toolchain for later builds, but each build starts from a fresh virtual file tree.
3. **Runner worker** (`src/runner.worker.ts`): a new worker for every run. It instantiates the program with `wasi_snapshot_preview1` from [@bjorn3/browser_wasi_shim](https://www.npmjs.com/package/@bjorn3/browser_wasi_shim) and nothing else: stdin is empty, stdout and stderr are captured separately (64 KiB each), and the program gets no preopened directory. The page terminates the worker after the program ends or after 5 s.
4. Output is shown as text only. The production build sets a Content Security Policy that allows `'wasm-unsafe-eval'` but not JavaScript `eval`, inline scripts or other origins.

Exact commands, as recorded by the smoke test (default profile: C17, not strict):

```sh
clang --target=wasm32-wasip1 -std=c17 -O0 -Wall -Wextra -fno-color-diagnostics -c greet.c -o greet.o
clang --target=wasm32-wasip1 -std=c17 -O0 -Wall -Wextra -fno-color-diagnostics -c main.c -o main.o
clang --target=wasm32-wasip1 -Wl,--max-memory=67108864 -Wl,--stack-first,-z,stack-size=1048576 greet.o main.o -o program.wasm
```

The link step caps the program's linear memory at 64 MiB and puts a 1 MiB stack first, so a stack overflow traps instead of overwriting globals. `clang -v` shows the driver then runs `wasm-ld -m wasm32 … crt1-command.o greet.o main.o -lc libclang_rt.builtins.a`.

## Reproduce

Requires Node 22.12 or later and pnpm 10.28.0.

```sh
cd experiments/web-01-clang-wasm
pnpm install --frozen-lockfile
pnpm exec playwright install chromium   # skip if Chromium for Playwright 1.63.0 is already installed
pnpm build                              # strict typecheck, then Vite production build
pnpm smoke                              # serves dist/ and runs the checks in headless Chromium; prints JSON
pnpm standards > c-standards-report.md  # C89 to C2y matrix in headless Chromium (about 1 minute)
pnpm dev                                # manual check: open the printed URL and press "Compile and run"
```

## Checks performed

Run on 2026-12-07 with `pnpm build && pnpm smoke` (exit status 0, `failures: []`, no console errors), in a Linux x86-64 cloud container.

| # | Case | Fixture | Observed |
| --- | --- | --- | --- |
| 1 | Cold build and run | `two-file-c17/*` | Exit 0; stdout equals `expected-stdout.txt`; three steps, no diagnostics; both compile steps carry `-std=c17` |
| 2 | Warm build and run, same compiler worker | `two-file-c17/*` | Same output; toolchain not reloaded |
| 3 | Compile error | `negative/compile-error.greet.c` | `greet.c:6:55: error: use of undeclared identifier 'nme'; did you mean 'name'?` (column checked against the source); `main.c` still compiled; no link step |
| 4 | Link error | `negative/link-error.main.c` | `wasm-ld: error: main.o: undefined symbol: farewell` |
| 5 | Non-zero exit and stderr | `negative/exit-code.main.c` | Exit 3; stderr `about to fail`; stdout empty |
| 6 | Host and project files | `negative/host-file.main.c` | `fopen` of `/etc/passwd`, `main.c` and `../secret.txt` all fail with `No such file or directory` |
| 7 | Import outside WASI | `negative/foreign-import.main.c` | Instantiation refused (`TypeError: WebAssembly.instantiate(): Import #0 "env"…`); program never starts |
| 8 | Endless loop | `negative/runaway.main.c` | Worker terminated at the 5 s deadline; page stayed usable |
| 9 | Run after the endless loop | `two-file-c17/*` | Exit 0 with the expected output |

Also checked by hand: `pnpm dev` (Vite dev server) runs case 1 correctly, and the fixture's output matches native GCC 13.3.

## Versions

| Component | Version | Source |
| --- | --- | --- |
| Clang and LLD (`wasm-ld`) | 21.1.4, `+assertions` build | `clang --version`: YoWASP/llvm-project `c37f6c36d202f1454181a98a68fda9fb44b45671` |
| Toolchain package | `@yowasp/clang` 21.1.4-3 (published 2025-10-26) | built with jco 1.15.1 and @yowasp/runtime 11.0.67 |
| Sysroot | wasi-libc `93bd1f6048b163ca9b12336a4758a6f5c11c908c` (`wasi-sdk-26-1`), libc++ 21.1.4, compiler-rt builtins | inside `llvm-resources.tar` |
| Program target | `wasm32-wasip1` (WASI preview 1), LLVM 21 default CPU features | |
| WASI host for the program | `@bjorn3/browser_wasi_shim` 0.4.2 | |
| Build and test | Vite 8.4.1, TypeScript 7.0.2, Playwright 1.63.0, Node 22.23.5, pnpm 10.28.0 | |
| Browser | Chromium 158.0.8127.88 (Playwright build, headless) | |

SHA-256 of the toolchain files in `@yowasp/clang` 21.1.4-3 (pnpm also verifies the package's integrity hash from `pnpm-lock.yaml`):

```text
4677de03b671ffc7a7c9fb9eae1b9318ed94fb98e47c4f28935ea41cd9410f5d  llvm.core.wasm
960c326eb9b5db7aedbc169540421587a2d3f3ff987e93d6ad5b4da43430ffd4  llvm.core2.wasm
63680c043192abac4700bbda6a78e4c19b139fa086b1e872d1c6915d37a428a8  llvm.core3.wasm
f544dc9cc46f88a0f22d1b839a4fb0853dce2d6e231d880bd19754c59a5a234d  llvm.core4.wasm
87a8be5f079692dee3e01c419361f766e2664c4fc60e01278858a8470f3c87d4  llvm-resources.tar
```

## Download size and timings

| File | Uncompressed | gzip, as served by `vite preview` | Brotli 11 (computed, not served) |
| --- | ---: | ---: | ---: |
| `llvm.core.wasm` (Clang + LLD) | 72.7 MB | 22.1 MB | 14.6 MB |
| `llvm-resources.tar` (headers and libraries) | 29.6 MB | 4.3 MB | 2.8 MB |
| Three small `llvm.core*.wasm` | 0.04 MB | 0.02 MB | 0.01 MB |
| **Total** | **102.3 MB** | **26.5 MB** | **17.5 MB** |

Timings from the smoke run, from localhost with no network delay, so they **do not represent a classroom**: across five runs, toolchain fetch and compile took 2.5–2.7 s; the first compile step about 0.3 s; later compile and link steps 35–130 ms each; a warm build and run of the two-file program 0.22–0.27 s in total; the program itself 1–6 ms. WEB-13 owns real measurements on named classroom hardware and networks.

## C standards (C89 to C23)

Run on 2026-12-07 with `pnpm build && pnpm standards` in Chromium 158 (exit status 0: every sanity check passed). The full generated tables are in [c-standards-report.md](c-standards-report.md). The cases are in [`scripts/c-standard-cases.mjs`](scripts/c-standard-cases.mjs) and the edition programs in [`fixtures/standards`](fixtures/standards).

**Language: every edition compiles and runs.** Clang 21.1.4 accepts C89, C95, C99, C11, C17, C23 and the C2y draft, with `__STDC_VERSION__` respectively undefined, `199409`, `199901`, `201112`, `201710`, `202311` and `202400`. A program written for each of C89, C99, C11, C17 and C23 compiles with no diagnostic under `-pedantic-errors` in its own edition, links and prints its expected output. Native GCC 13.3 and Clang 18.1 print the same for the C89, C99 and C11 programs. The C23 output was checked by hand, because neither native compiler here supports `constexpr` and `#embed`.

**C23 language: all 16 C23 features tested work** in strict C23 mode: `bool`/`true`/`false` and `nullptr` keywords, `constexpr`, `typeof`, `auto` type inference, `[[attributes]]`, `static_assert` without a message, binary literals, digit separators, `_BitInt`, enums with a fixed underlying type, empty initializers `{}`, `#embed`, `#elifdef`, `unreachable()` and labels before declarations. The two C23 removals behave as the standard says: K&R definitions and calling `f()` with arguments compile with a warning up to C17 and fail in C23. From the C2y draft, `_Countof` and `0o` octal literals work. `if (int x = …; x)` does not yet work in Clang 21.

**Strict mode matters for "choose your standard".** Without `-pedantic-errors`, an older standard silently accepts many newer features. In C17, for example, `[[nodiscard]]`, binary literals, enums with a fixed type and `{}` initializers compile with no diagnostic at all. In C89, `long long`, designated initializers and variable-length arrays compile with no diagnostic. With `-pedantic-errors`, each is rejected with a message naming the edition that added it (for example `binary integer literals are a C23 extension`). Strict C17 also rejects `int f();` (valid but obsolescent), because `-Wstrict-prototypes` is part of `-pedantic`.

**Moving up can break programs.** The C11 program compiles in C23 only with a warning, and fails in strict C23, because C23 changed `u8"…"` literals to `unsigned char` arrays.

**C library: older editions mostly work; C23 additions mostly missing.** wasi-libc (revision `93bd1f60`, musl-based) is the limit, not the compiler. The headers in the newer `@yowasp/clang` 22.0.0 snapshot have the same C23 gaps (checked: no `<stdbit.h>`, `memset_explicit`, `free_sized`, `strfromd` or `__STDC_VERSION_STDIO_H__`).

| Edition | Works | Fails or differs |
| --- | --- | --- |
| C89/C95 | `time`, `localtime`, `rand`, `getenv` (empty environment), `setlocale`, `<iso646.h>`, `<wctype.h>`; `assert` failure prints its message, then traps | `clock()` links only with `-D_WASI_EMULATED_PROCESS_CLOCKS -lwasi-emulated-process-clocks`; `setjmp`/`longjmp` needs Wasm exception handling (`-mllvm -wasm-enable-sjlj`, not tried); `signal` needs `-D_WASI_EMULATED_SIGNAL`; `printf("%Lf")` traps unless linked with `-lc-printscan-long-double`; `system` and `tmpfile` do not exist; `fopen` fails without a virtual folder (WEB-09) |
| C99 | `<complex.h>`, `<tgmath.h>`, `<fenv.h>`, `<inttypes.h>`, `<wchar.h>`, `printf("%a")`, `fma`/`round`/`cbrt` | — |
| C11 | `<uchar.h>`, `aligned_alloc`, `timespec_get`, `quick_exit`, `_Atomic`, `_Thread_local` | `<threads.h>` declares functions that do not link (`thrd_create`), yet `__STDC_NO_THREADS__` is not defined. Annex K is absent, as `__STDC_LIB_EXT1__` correctly says |
| C23 | `<stdckdint.h>` (from Clang), `INT_WIDTH`, `strdup`; `strndup`, `memccpy`, `gmtime_r` and `timegm` only with `#define _DEFAULT_SOURCE` | No `<stdbit.h>`; `printf("%b")` prints nothing; `strtol("0b101", 0, 0)` returns 0; no `memset_explicit`, `free_sized`, `memalignment` or `strfromd`; `__STDC_VERSION_STDIO_H__` not defined |

**What this means for C17 and C23 at launch.** C17 works today, apart from the C89-era library gaps above, which also apply to C17. The C23 *language* works today. Full C23 *library* support needs either a wasi-libc that implements it, or small Klisson-provided additions (for example a header-only `<stdbit.h>`, `memset_explicit` and `free_sized`, and the `%b` and `0b` conversions). That choice belongs to CORE-02 and REL-01. Every older edition can be offered per project with the same compiler, as long as the profile passes the exact `-std` value and strict mode.

## Licensing

Nothing in this folder vendors binaries; pnpm downloads them. A deployed build would redistribute the items marked "shipped", so their notices must ship with it (F-07, WEB-02). This experiment's own code, like the rest of the repository, is licensed under AGPL-3.0-or-later (see [LICENSE](../../LICENSE)).

| Component | Licence | Shipped to users |
| --- | --- | --- |
| LLVM, Clang, LLD, libc++, libc++abi, compiler-rt | Apache-2.0 WITH LLVM-exception | Yes, inside `@yowasp/clang` |
| wasi-libc | Apache-2.0 WITH LLVM-exception, or Apache-2.0, or MIT. Bundled third-party parts keep their own licences: musl (MIT), cloudlibc (BSD-2-Clause), musl-fts (BSD-3-Clause), dlmalloc (CC0) | Yes, and **linked into every compiled program** |
| `@yowasp/clang` packaging | **Unclear**: `package.json` says ISC; the README and the repository's `LICENSE.txt` say Apache-2.0. The npm package contains no licence file | Yes |
| YoWASP runtime (bundled into `bundle.js`) | ISC | Yes |
| jco-generated bindings | jco is Apache-2.0 WITH LLVM-exception; the status of the generated code is not stated | Yes |
| `@bjorn3/browser_wasi_shim` | MIT OR Apache-2.0 | Yes |
| Vite, TypeScript, Playwright | MIT, Apache-2.0, Apache-2.0 | No (development only) |

Open questions for F-07: confirm the YoWASP licence with upstream, and decide what notice an exported or shared compiled program needs, because it contains musl and cloudlibc code.

## Limitations and findings

- **Only Chromium was tested.** Firefox and Safari were not available here. The compiler itself is built with `-mcpu=lime1`, and programs use LLVM 21's default WebAssembly features, so each target browser must be checked (F-03, WEB-05).
- **The Clang driver is emulated.** WASI cannot start processes, so YoWASP runs `clang -###` and then runs the listed `cc1` and `wasm-ld` jobs itself. Its README warns this can deviate from the real driver. YoWASP's exit code on failure is always 1; this experiment only uses it as pass or fail.
- **The compiler is an assertions-enabled build.** It is slower but stops on internal errors instead of miscompiling.
- **Compiler memory is not bounded by this page.** YoWASP links Clang with a 4 GiB memory ceiling. Memory was not measured (WEB-12).
- **The program has no input and no files.** stdin is empty and there is no virtual directory. WEB-07 (stdin and streams) and WEB-09 (capabilities and virtual files) own these. The 5 s deadline is a safety backstop, not WEB-08's Stop button and limits.
- **Diagnostics are raw text.** Mapping them to editor ranges is CORE-04.
- **Standards are a `-std` allow-list, not profiles.** GNU dialects (`gnu17`, …), per-standard library flags and saved project profiles are CORE-02's work; REL-01 publishes the supported matrix.
- **No bundle manifest or cache.** pnpm's lockfile integrity is the only verification. A digest-checked, versioned bundle is WEB-02; caching and offline use are WEB-04 and WEB-13.
- **C++ was not tried.** `libc++` is in the sysroot, but C++17 is WEB-11.
- **No cross-origin isolation needed.** Nothing uses `SharedArrayBuffer`, so no COOP/COEP headers are required for this path. Interactive `scanf` would need them or another bridge (WEB-07).
- **The toolchain runs under a strict CSP** with `'wasm-unsafe-eval'` and without `'unsafe-eval'`. Vite must not inline the small `.wasm` files as `data:` URLs (`assetsInlineLimit: 0`), or the CSP blocks them.
- **A WASI host bug to handle before passing arguments.** In `browser_wasi_shim` 0.4.2, `args_sizes_get` counts UTF-16 code units while `args_get` writes UTF-8 bytes, so non-ASCII program arguments would be sized wrongly. This experiment passes only `program.wasm`. Read in the source, not exercised.

## Candidate recommendation and what could disprove it

**Recommendation.** Use `@yowasp/clang` as the first candidate for WEB-02 packaging. It is a recent LLVM release (21.1.4, with a 22.x line in progress), maintained, and splits compile and link into explicit steps with a standard `wasm32-wasip1` sysroot. It ran the whole pipeline here with no patches. The handbook's other candidates were not run: BrowserCC (Emscripten-built Clang, last commit April 2025, compiles one source per call) and the older wasm-clang assets used by CODEX_C (useful as a control case).

**What would disprove it.** Any of these would send the evaluation back to the alternatives:

- A Firefox or Safari version Klisson must support cannot run the toolchain or the compiled programs.
- The 17–27 MB compressed download takes too long on agreed classroom hardware and networks.
- Compiler memory exceeds what a school laptop's browser tab can hold.
- Upstream licence terms cannot be clarified.
