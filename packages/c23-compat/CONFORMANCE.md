# Conformance to C23

How each unit is checked against ISO/IEC 9899:2024 (C23), what the checks found, and what they cannot prove. The goal is that a learner's C23 program behaves exactly as the standard says, whether a function comes from this module or, later, from the C library.

**Last full run:** 2026-12-07, `@yowasp/clang` 21.1.4-3 (wasi-libc `93bd1f60`), native reference Clang 18.1.3 with glibc 2.39 (the GitHub `ubuntu-24.04` runner). `pnpm check` and `pnpm crosscheck` both pass; [fault injection](#fault-injection) caught 13 of 14 planted faults, and the one it missed is a difference that no C program can observe.

## The checks

Every check runs in CI on each pull request. "Strict" means `-std=c23` and `-std=c2y` with `-pedantic-errors -Wall -Wextra -Werror`.

| #   | Check              | What it proves                                                                                                                                                                                                  | Where                                      |
| --- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| A   | Exact prototypes   | Each function has exactly the type of its C23 synopsis: `static_assert(_Generic(&f, <C23 type>: 1, default: 0))`. Also the result type of each type-generic call.                                               | each unit's `test.c`                       |
| B   | Behaviour          | Edge cases and large samples, compiled strict and compared with `test.expected.txt` line by line. Each function is also called through a pointer, since every library function must be a real function (7.1.4). | `test.c`, check step 5                     |
| C   | Second library     | The same C program built natively against glibc and for WebAssembly with the overlay must print identical output. glibc is an independent implementation of the same C23 functions.                             | `crosscheck.c`, `pnpm crosscheck`          |
| D   | Exact names        | Each header the overlay adds or extends declares the identifiers C23 lists for it, all of them, plus reserved names (`__x`, `_X`) only, and nothing at all below C23 (7.1.2, 7.1.3).                            | `identifiers` in `unit.json`, check step 8 |
| E   | Macro-safe headers | Header text uses only keywords, reserved names and the unit's own identifiers, so a program may `#define value 1` (or any other ordinary name) before including the header.                                     | check step 9                               |
| F   | Include order      | Each overlay header compiles strict when included twice, before and after every other C23 standard header (7.1.2: headers may be included in any order, more than once).                                        | check step 10                              |
| G   | Rejected calls     | Calls C23 does not allow, such as `stdc_leading_zeros(true)`, fail to compile with a clear message instead of giving a wrong answer.                                                                            | `fail-*.c`, check step 5                   |
| H   | Optimizer          | `memset_explicit` is still called at `-O2` when the buffer is never read again. A plain `memset` in the same function is removed (verified as a control).                                                       | `asm-*.c`, check step 5                    |
| I   | No side effects    | C17 programs and C23 programs that use none of it build to the same bytes with and without the overlay; the overlay builds reproducibly.                                                                        | check steps 2, 6, 7                        |

## Unit by unit

Clause numbers follow ISO/IEC 9899:2024 (N3220 numbering). The letters refer to the checks above.

### stdbit — `<stdbit.h>` (7.18)

- **Only the listed names** (7.18.1): the header makes available `size_t`, `intN_t`, `uintN_t`, `int_leastN_t` and `uint_leastN_t`, and nothing else from `<stddef.h>` or `<stdint.h>` (no `NULL`, `INT8_MAX`…). D, A (sizes). _Fixed on 2026-12-07: the header used to include all of `<stddef.h>` and `<stdint.h>`._
- **Macros**: `__STDC_VERSION_STDBIT_H__` is `202311L`; `__STDC_ENDIAN_LITTLE__`, `__STDC_ENDIAN_BIG__` and `__STDC_ENDIAN_NATIVE__` are distinct and usable in `#if` (7.18.1, 7.18.2). B, C.
- **70 typed functions** (14 families × `uc us ui ul ull`, 7.18.3 to 7.18.16): exact types, including `bool` for `stdc_has_single_bit` and the argument type for `stdc_bit_floor`/`stdc_bit_ceil`. A. Results: every `unsigned char` and `unsigned short` value against a bit-by-bit reference, plus boundaries and 4096 samples for the wider types (B); 20 000 pseudo-random values and all boundaries per type, identical to glibc (C).
- **Type-generic functions**: accept the five standard unsigned types and `unsigned _BitInt(8/16/32/64)`, with the result type C23 gives (A, B, C); reject `bool`, signed types and other `_BitInt` widths (G); evaluate their argument exactly once (B).
- **Edge values**: `stdc_bit_floor(0)` is 0, `stdc_bit_ceil(0)` is 1, and `stdc_bit_ceil` returns 0 when the power of 2 does not fit in the type, as glibc and FreeBSD do. B, C.
- **Macro-safe**: parameters are unnamed in prototypes and reserved (`__value`, `__name`) in macros. E. _Fixed on 2026-12-07: the macros used `name` and `value`._

### memset_explicit — `<string.h>` (7.26.6.2)

- Exact type `void *memset_explicit(void *, int, size_t)`. A.
- Same bytes and return value as `memset` for 2 601 combinations of start, length and value. B.
- The store is never removed, even when the object is not read again, which is the function's purpose. H.
- No cross-check: glibc 2.39 does not have it.

### string-posix-names — `memccpy`, `strndup` in `<string.h>` (7.26.2)

- Declarations only; the definitions are the C library's (musl). Exact types, `restrict` included. A, plus a manual review (see [limits](#what-the-checks-cannot-prove)).
- `memccpy` stops after the first byte equal to `(unsigned char)c` (including `c` values above 255 and negative) and returns the next position, or a null pointer. `strndup` copies at most `n` bytes, always adds the terminator and reads no further than `n` bytes, even from an unterminated array. B, C.

### free_sized — `free_sized`, `free_aligned_sized` in `<stdlib.h>` (7.24.3)

- Exact types. A.
- The blocks are really released: 1 000 rounds of 1 MiB blocks from `malloc`, `calloc` and `realloc` run out of memory otherwise (a planted fault stopped at round 25), plus `aligned_alloc` blocks at alignments 1 to 65 536. A null pointer does nothing. B.
- No cross-check: glibc 2.39 does not have them.

### memalignment — `<stdlib.h>` (7.24.9)

- Exact type `size_t memalignment(const void *)`. A.
- Returns the largest power of 2 that divides the address, 0 for a null pointer: checked at every byte offset of an 8 192-byte buffer aligned to 4 096, on `aligned_alloc` blocks, and at least `alignof(max_align_t)` for `malloc`. B.
- No cross-check: glibc 2.39 does not have it.

### strfrom — `strfromd`, `strfromf`, `strfroml` in `<stdlib.h>` (7.24.1)

- Exact types, `restrict` included. A.
- Equivalent to `snprintf` with the same format, as C23 defines them: identical results for 8 conversions × 7 precisions × 6 buffer sizes × 36 values (B), and identical strings and return values to glibc for 22 formats, 6 buffer sizes (0 with a null pointer up to large enough), special values and 3 000 random bit patterns (C).
- `strfromf` converts its argument to `double` exactly, so the precision applies as for `double`. B, C.

### call_once — `call_once`, `once_flag`, `ONCE_FLAG_INIT` in `<stdlib.h>` (7.24, described in 7.28.2.1)

- Available from `<stdlib.h>` alone, and still compatible when `<threads.h>` is included too. A, D, F.
- `ONCE_FLAG_INIT` initializes static and automatic flags, arrays of flags and structure members. B.
- Each function runs exactly once per flag, with nested calls on other flags. B, C.

### time-posix-names — `gmtime_r`, `localtime_r`, `timegm` in `<time.h>` (7.29)

- Declarations only (musl's definitions). Exact types, `restrict` included. A, manual review.
- `gmtime_r` and `localtime_r` return their buffer; `timegm` inverts `gmtime_r` and normalizes out-of-range fields. Edge dates and 100 000 random times in ±10¹¹ seconds, identical to glibc in UTC. B, C.

### timespec_getres — `<time.h>` (7.29.2)

- Exact type. A.
- `TIME_UTC` is supported and returned; every other base from −1 000 to 1 000 returns 0, as for `timespec_get`; a null pointer is accepted; repeated calls agree. B, C (properties only, since resolutions differ between hosts).

### stdint-widths — `*_WIDTH` macros in `<stdint.h>` (7.22.2, 7.22.3)

- All 33 macros exist, are integer constant expressions usable in `#if`, equal the width of their type (checked against `sizeof` and the type's maximum) and meet the 7.22.3 minimums. B. Exact-width and minimum-width values equal glibc's, and the others keep the same relation to their types. C.

## Fault injection

To check that the checks catch real mistakes, each fault below was planted in a clean tree, the relevant checks were run, and the file was restored (2026-12-07).

| Fault planted                                                        | Caught by                              |
| -------------------------------------------------------------------- | -------------------------------------- |
| `stdc_bit_ceil(0)` returns 0                                         | B (`FAIL stdc_bit_ceil_uc(0)`…), C     |
| `stdc_*` type-generic forms drop `unsigned _BitInt(64)`              | B, C (compile errors)                  |
| `<stdbit.h>` includes all of `<stdint.h>`                            | D (`declares names C23 does not list`) |
| `memset_explicit` declared `__attribute__((pure))`, so it can vanish | H, B (`-Wunused-value`)                |
| `timegm` takes `const struct tm *`                                   | A                                      |
| extra macro `ONCE_FLAG_DONE` in `<stdlib.h>`                         | D, E                                   |
| `INT_FAST16_WIDTH` is 32                                             | A, B, C                                |
| `memalignment` off by one at some addresses                          | B                                      |
| `free_sized` does not free                                           | B (`allocation failed in round 25`)    |
| `timespec_getres` accepts any non-zero base                          | B, C                                   |
| `strfromd` accepts a field width                                     | B                                      |
| `strfromf` ignores the precision                                     | B (1 260 differences), C               |
| `call_once` runs the function on every call                          | B, C                                   |
| `memccpy` declared without `restrict`                                | **not caught**, see below              |

## What the checks cannot prove

- **`restrict` and other parameter qualifiers.** C ignores them when comparing function types (6.7.6.3), so check A cannot see them, and no program can tell the difference. They were reviewed by hand against the C23 synopses on 2026-12-07 (Clang's view of every declaration: `memccpy`, `strfromd/f/l`, `gmtime_r` and `localtime_r` have them where C23 does). Repeat this review when a declaration changes.
- **Undefined behaviour is not diagnosed.** `free_sized` with a wrong size, `call_once` called from inside its own function, or an invalid `strfrom*` format are undefined in C23. The module does something safe (releases the block, returns, stores an empty string and returns −1 with `errno` set to `EINVAL`) but cannot detect every misuse.
- **Unspecified output is not compared.** C23 leaves the digit before the point unspecified for `%a` of subnormal numbers (7.23.6.1): glibc prints `0x0.0000000000001p-1022`, musl `0x1p-1074`. Those cases, and `%a` for `long double` (whose format differs between the two targets), are left out of the cross-check.
- **Three units have no second library.** glibc 2.39 lacks `memset_explicit`, `free_sized` and `memalignment`; each `unit.json` says so in `crossCheckSkipped`. Add a `crosscheck.c` when the CI runner's C library gains them.
- **Single thread.** `call_once` assumes the single-threaded `wasm32-wasip1` target.
- **Exact standard wording.** The ISO text itself was not available here. Clause numbers come from the N3220 draft's contents; behaviour from the C23 proposals (N3022 for `<stdbit.h>`, N2840 for `call_once`), glibc's manual and FreeBSD's manual pages, which agree with each other.
- **Browsers.** The checks run the programs in Node.js through the IDE's WASI host. A run in each supported browser comes with the runtime (WEB-05).

## Keeping it true

- Every pull request runs checks A to I in CI.
- Every three months, [UPSTREAM.md](UPSTREAM.md) records whether musl or wasi-libc now provide any of these functions, so units can be removed when the C library catches up.
- When a unit changes, add a test or cross-check line for the change, update this page, and repeat the fault injection for that unit.
