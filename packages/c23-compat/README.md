# @klisson/c23-compat

C23 library functions that the browser C toolchain does not have yet, packaged so that each one can be removed on its own once the C library provides it.

**Task:** REL-01a, proposed for the [implementation checklist](https://github.com/Klisson-net/project-info/blob/main/TODO.md). **Status:** not yet used by the IDE. The C toolchain bundle ([`packages/toolchain`](../toolchain), WEB-02) ships it as `c23-compat.tar`; compiling from the IDE is WEB-05. [Using it from the runtime](#using-it-from-the-runtime) is the contract for them.

## Why it exists

Clang 21 accepts the whole C23 _language_, but the C library it compiles against, wasi-libc (based on musl), has almost none of the C23 _library_ additions: no `<stdbit.h>`, no `memset_explicit`, no `printf("%b")` (found by WEB-01b, see [C standards (C89 to C23)](../../experiments/web-01-clang-wasm/README.md#c-standards-c89-to-c23)). Neither musl 1.2.6 (March 2026) nor the wasi-libc in wasi-sdk 34 (August 2026) adds them. This module fills the gaps for programs compiled as C23 or later, until wasi-libc catches up.

It is an **overlay**: extra headers and a small static library that sit beside the C library, never a modified copy of it. Removing it restores the toolchain exactly as shipped.

## What it provides

[INVENTORY.md](INVENTORY.md) lists all 138 C23 library items this module tracks, with each one's status in the pinned C library, with the overlay, and the unit or planned task that covers it. Summary for `@yowasp/clang` 21.1.4-3 (wasi-libc `93bd1f60`):

| Unit                                             | Adds                                                                                                                                                             | Kind                         |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| [`stdbit`](units/stdbit)                         | `<stdbit.h>`: all 14 function families for the 5 unsigned types, the type-generic forms (which also accept `unsigned _BitInt(8/16/32/64)`) and the endian macros | New header and functions     |
| [`memset_explicit`](units/memset_explicit)       | `memset_explicit` in `<string.h>`                                                                                                                                | New function                 |
| [`string-posix-names`](units/string-posix-names) | `memccpy`, `strndup` declared in `<string.h>`                                                                                                                    | Declarations only            |
| [`free_sized`](units/free_sized)                 | `free_sized`, `free_aligned_sized` in `<stdlib.h>`                                                                                                               | New functions                |
| [`memalignment`](units/memalignment)             | `memalignment` in `<stdlib.h>`                                                                                                                                   | New function                 |
| [`strfrom`](units/strfrom)                       | `strfromd`, `strfromf`, `strfroml` in `<stdlib.h>`                                                                                                               | New functions                |
| [`call_once`](units/call_once)                   | `call_once`, `once_flag`, `ONCE_FLAG_INIT` in `<stdlib.h>`                                                                                                       | New function and definitions |
| [`time-posix-names`](units/time-posix-names)     | `gmtime_r`, `localtime_r`, `timegm` declared in `<time.h>`                                                                                                       | Declarations only            |
| [`timespec_getres`](units/timespec_getres)       | `timespec_getres` in `<time.h>`                                                                                                                                  | New function                 |
| [`stdint-widths`](units/stdint-widths)           | `INT8_WIDTH` … `WINT_WIDTH` in `<stdint.h>`                                                                                                                      | Macros only                  |

"Declarations only" means the C library already contains the function but declares it only for POSIX or GNU programs, so a strict `-std=c23` program cannot call it.

Still missing, and planned as separate tasks (proposed in the handbook checklist):

- **REL-01b** — `printf`/`scanf` `%b`, `%B`, `%wN`, `%wfN`; `strtol`, `strtoimax`, `wcstol` and their relatives reading `0b`; the `PRIb`/`SCNb` macros. These change functions the C library already has, so they need a different technique (wrapping them at link time) and their own review.
- **REL-01c** — the new `<math.h>` functions (`sinpi`, `exp10m1`, `rootn`, `roundeven`, `fmaximum`, …), `FLT_SNAN` and `*_IS_IEC_60559` in `<float.h>`.
- **REL-01d** — `char8_t`, `mbrtoc8`, `c8rtomb`; `const`-preserving `strchr`, `bsearch`, `wcschr` and relatives; `assert(...)` with commas; the new `<fenv.h>` functions; and the `__STDC_VERSION_*_H__` macros of headers that become complete.

## How it works

For a program compiled with `-std=c23` or `-std=c2y`, and only then, the runtime adds the overlay:

```text
c23-compat/include/stdbit.h                          a new header, copied from units/stdbit/include
c23-compat/include/string.h                          generated wrapper (below)
c23-compat/include/__klisson_c23compat/<unit>/string.h  one unit's additions to <string.h>
c23-compat/lib/libc23compat.a                        every unit's src/*.c, compiled
```

and two arguments: `-isystem c23-compat/include` on every compile step and `c23-compat/lib/libc23compat.a` on the link step. A generated wrapper looks like this:

```c
#include_next <string.h>          /* the C library's own header, unchanged */
#if defined(__STDC_VERSION__) && __STDC_VERSION__ >= 202311L
#include <__klisson_c23compat/memset_explicit/string.h>
#include <__klisson_c23compat/string-posix-names/string.h>
#endif
```

Properties that `pnpm check` verifies on every run:

- **Nothing changes for older standards.** C17 and earlier programs never get the overlay, and even if they did, the wrappers add nothing below C23: a C17 program that names its own function `memalignment` builds to the same bytes either way.
- **Nothing is added that a program does not use.** A C23 program that calls none of these functions links to exactly the same bytes with and without the overlay. The linker takes a function from the archive only when the program calls it.
- **The build is reproducible.** Two builds produce identical files (SHA-256 in `dist/manifest.json`).
- **Strict C23 is respected.** Every unit's test compiles with `-std=c23` and `-std=c2y`, `-pedantic-errors -Wall -Wextra -Werror`.
- **The headers match C23 exactly.** Each function has its C23 type, each header declares exactly the names C23 lists for it (plus reserved ones), a program may define ordinary names as macros before including it, and it can be included in any order and more than once.

`pnpm crosscheck` also compares the results with a second implementation, the native glibc. [CONFORMANCE.md](CONFORMANCE.md) maps each C23 requirement to the check that covers it, with the results of planting deliberate faults and the limits of the checks. [UPSTREAM.md](UPSTREAM.md) tracks each unit's upstream patch and holds the quarterly check log.

## Commands

Run them in `packages/c23-compat`, or from the repository root with `pnpm --filter @klisson/c23-compat <command>`.

| Command                                | What it does                                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `pnpm check`                           | All checks below, with the pinned toolchain (about 50 seconds). CI runs it on every pull request.  |
| `pnpm crosscheck`                      | Builds each `crosscheck.c` natively and for WebAssembly and compares the output. CI runs it too.   |
| `pnpm check --markdown > INVENTORY.md` | The same, then rewrites [INVENTORY.md](INVENTORY.md). Commit it whenever an item's status changes. |
| `pnpm build`                           | Writes the overlay and `manifest.json` to `dist/` for the runtime to bundle.                       |
| `pnpm test`                            | Fast checks without the compiler: units, inventory and generated headers agree.                    |

`pnpm check`:

1. loads every unit and checks that it only provides items listed in [inventory.ts](inventory.ts), each by one unit;
2. builds the overlay twice and compares the results;
3. probes every inventory item **without** the overlay and compares the result with the `upstream` status recorded in `inventory.ts`;
4. probes every item **with** the overlay: items a unit provides must pass, and nothing else may change;
5. compiles, runs and compares every unit's `test.c` with `test.expected.txt`, in C23 and C2y, checks that each `fail-*.c` is rejected with its expected message, and that the `-O2` assembly of each `asm-*.c` matches its `expect-asm` line;
6. checks that a program using none of it is byte-identical with and without the overlay;
7. checks that a C17 program is byte-identical with and without the overlay, even when it uses the new names for its own functions;
8. checks that each header the overlay adds or extends declares exactly the `identifiers` its units list, plus reserved names, and nothing below C23;
9. checks that the overlay's header text uses no name a program may define as a macro;
10. compiles each of those headers twice, before and after every other standard header.

`pnpm crosscheck` compiles each unit's `crosscheck.c` with the native compiler (`clang`, or `KLISSON_NATIVE_CC`) and C library, runs it in UTC, then builds it for WebAssembly with the overlay in C23 and C2y, and requires identical output. CI runs it on Ubuntu 24.04 (Clang 18, glibc 2.39).

The probes use the same Clang, LLD and wasi-libc as the browser (`@yowasp/clang`, run by Node.js), and run programs under the IDE's WASI host (`@bjorn3/browser_wasi_shim`).

## Layout of a unit

A unit is one folder in `units/`. Nothing else lists the units, so adding or deleting the folder is the whole change.

```text
units/memset_explicit/
  unit.json            title, C23 clause, the inventory items it provides ("provides"),
                       and every name C23 adds to the header for them ("identifiers")
  extends/string.h     declarations appended to <string.h> (optional)
  include/<name>.h     a header the C library does not have at all (optional)
  src/*.c              definitions compiled into libc23compat.a (optional)
  test.c               a program that exercises everything the unit adds
  test.expected.txt    its exact standard output
  fail-*.c             programs that must not compile (optional); the first line
                       says what the error must contain: // expect-error: ...
  asm-*.c              programs whose -O2 assembly must match a regular expression
                       (optional): // expect-asm: ...
  crosscheck.c         a program whose output must equal a native C library's
```

`unit.json` may also give `testLinkFlags` for the unit's test, as `strfrom` does to link the long-double `printf` support. `identifiers` may use braces, as in `"stdc_leading_zeros{,_uc,_us}"`. A unit without `crosscheck.c` must say why in `crossCheckSkipped`, usually because the native C library does not have the function yet.

## Adding a unit

1. Check [INVENTORY.md](INVENTORY.md). If the item is not listed, add it to [inventory.ts](inventory.ts) with a probe and `upstream: "missing"` (or `"hidden"`), and run `pnpm check` to confirm the status.
2. Create `units/<id>/` with `unit.json` (including `identifiers`), the header additions or new header, the sources, `test.c` and `test.expected.txt`, and `crosscheck.c` where the native C library has the function. Copy an existing unit of the same kind. In `test.c`, assert each function's exact C23 type, as the other units do.
3. Follow the rules:
   - Declare things only for C23 and later. The wrappers already do this for `extends/`; a new header in `include/` should `#error` below C23, as `stdbit.h` does.
   - Use reserved names (`__klisson_…`, `__KLISSON_…`) for anything that is not part of the standard, and no parameter names in declarations.
   - Do not replace a function the C library already defines. That needs the REL-01b technique and review.
   - Do not define a header's `__STDC_VERSION_*_H__` macro unless the header is then complete.
   - Where C23 leaves behaviour undefined and the unit chooses something, write it in a comment and test it.
   - Mark every file that ends up in programs `SPDX-License-Identifier: MIT-0` (see [Licence](#licence)).
4. Run `pnpm check` and `pnpm crosscheck`, then `pnpm check --markdown > INVENTORY.md`, add the unit to [CONFORMANCE.md](CONFORMANCE.md) and its upstream patch to [UPSTREAM.md](UPSTREAM.md), re-pin the toolchain bundle (see [Updating a unit](#updating-a-unit)), and commit with the task ID.

## Updating a unit

Edit its files and run `pnpm check`. If the output changes on purpose, update `test.expected.txt` and explain why in the commit. Any change to a unit changes the overlay, and with it the [toolchain bundle](../toolchain/README.md) that ships it: run `pnpm build`, then `pnpm --filter @klisson/toolchain bundle --update-pin`, and commit `packages/toolchain/src/pinned.ts` with the change.

## When the toolchain is upgraded

This module must use the same `@yowasp/clang` version as the browser compiler (today 21.1.4-3, as in the WEB-01 experiment). To upgrade:

1. Change the version of `@yowasp/clang` in the workspace catalog (`pnpm-workspace.yaml`), which this package and the [toolchain bundle](../toolchain/README.md) share, and run `pnpm install`.
2. Run `pnpm check`. Each difference from the recorded inventory is reported with what to do:

| Message                                                                               | What it means                                   | What to do                                                                                                                                          |
| ------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"X": the C library now provides it, so units/U must not.`                            | wasi-libc caught up on X.                       | [Remove](#removing-a-unit) X from unit U (or the whole unit), and set X to `upstream: "provided"` in `inventory.ts`.                                |
| `inventory.ts "X": expected upstream "missing", found "hidden"` (or any other change) | The C library changed X, but no unit covers it. | Record the new status in `inventory.ts`. If X is now provided, the planned task for it may no longer be needed.                                     |
| `units/U/test.c ... does not build cleanly` or a different output                     | The new compiler or library interacts with U.   | Read the diagnostic. A redeclaration conflict usually means the C library now declares the function: check its probe, then remove it from the unit. |

3. When `pnpm check` passes, regenerate INVENTORY.md, re-pin the toolchain bundle (see [Updating a unit](#updating-a-unit)) and commit everything together with the toolchain change.

## Removing a unit

When wasi-libc provides what a unit adds, `pnpm check` says so. Then:

1. Delete the unit's folder, `units/<id>/`. If only some of its items are now provided, remove just those declarations, sources and test lines instead, and remove them from `provides`.
2. In `inventory.ts`, set those items to `upstream: "provided"`.
3. Run `pnpm check` and `pnpm check --markdown > INVENTORY.md`, update the unit table above, remove the unit from [CONFORMANCE.md](CONFORMANCE.md), note the removal in the [check log](UPSTREAM.md#check-log), and re-pin the toolchain bundle (see [Updating a unit](#updating-a-unit)).
4. Commit with the task ID of the toolchain upgrade.

Programs need no change: they keep including the standard header and calling the standard function, which now comes from the C library.

## Removing the whole module

When the last unit is gone, or the runtime no longer needs any of it:

1. Remove the overlay from the runtime: the `standards`, `compileFlags` and `linkInputs` from `dist/manifest.json`, and the bundled `c23-compat/` files (WEB-02, WEB-05).
2. Remove the CI steps `pnpm --filter @klisson/c23-compat check` and `pnpm --filter @klisson/c23-compat crosscheck` in `.github/workflows/ci.yml`.
3. Remove the `./packages/c23-compat` reference in the root `tsconfig.json`, the `packages/c23-compat/INVENTORY.md` line in `.prettierignore` and the row in the root README's workspace layout.
4. Delete `packages/c23-compat/` and run `pnpm install` to drop its dependencies from `pnpm-lock.yaml`.
5. Search the repository for `c23-compat` and `c23compat`; nothing should remain.

## Using it from the runtime

`pnpm build` writes `dist/manifest.json` and `dist/c23-compat/`. The runtime:

1. bundles `dist/c23-compat/` with the toolchain and verifies each file against the SHA-256 in the manifest (WEB-02);
2. checks that the manifest's `toolchain` equals the compiler it loads, and refuses to use the overlay otherwise;
3. for a project whose standard is in `standards` (today `c23` and `c2y`), places `c23-compat/` in the compiler's working directory, adds `compileFlags` to every compile step and adds `linkInputs` after the program's object files on the link step;
4. for every other standard, adds nothing.

The overlay is 15 files, 28 KB uncompressed (the archive is 9.8 KB).

## Known limits

- **`strfroml` formats like `printf("%Lf")`:** in this toolchain both need the program to be linked with `-lc-printscan-long-double`, or the C library stops the program with a message. Linking it by default is a profile decision (CORE-02).
- **Invalid `strfrom*` formats.** C23 leaves anything other than `%[.precision]` followed by one of `a A e E f F g G` undefined. These functions store an empty string, set `errno` to `EINVAL` and return -1.
- **Single thread.** `call_once` assumes the single-threaded `wasm32-wasip1` target. A threaded target would need the C library's implementation.
- **Tested in Chromium only** (headless Chromium 158, through the same compiler and WASI host), like WEB-01. Firefox and Safari follow with the runtime's browser matrix (F-03, WEB-05).
- **Not everything can be checked automatically.** [CONFORMANCE.md](CONFORMANCE.md#what-the-checks-cannot-prove) lists what the checks cannot prove, such as `restrict` qualifiers (reviewed by hand) and undefined behaviour.
- **`stdint-widths` values are for wasm32.** Its test checks each width against the type's size and maximum, so a different target fails the check instead of compiling with wrong values.

## Licence

The files that end up inside compiled programs (everything in `units/`) are licensed under [MIT-0](units/LICENSE), so programs that learners build and share carry no conditions from Klisson. The scripts that build and check the module are part of the Klisson platform and follow the repository's licence, AGPL-3.0-or-later. The package's `license` field, `AGPL-3.0-or-later AND MIT-0`, records both.

C23 references are to ISO/IEC 9899:2024. The implementation is original; no code was copied from other C libraries.
