# C standards matrix

Chromium 158.0.8127.88, 2026-12-07.

## Edition programs

Rows are programs written for one edition; columns are the `-std` used. `ok` means it compiled with no diagnostic, linked, ran and exited 0; `warning` means it ran after a diagnostic; `error` means it did not compile. Lenient / strict (`-pedantic-errors`).

| Program | c89 | c95 | c99 | c11 | c17 | c23 | c2y |
| --- | --- | --- | --- | --- | --- | --- | --- |
| c89 | ok | ok | ok | ok | ok | ok | ok |
| c99 | error | error | ok | ok | ok | ok | ok |
| c11 | error | error | error | ok | ok | warning / error | warning / error |
| c17 (two files, asserts C17) | n/a | n/a | n/a | n/a | ok | n/a | n/a |
| c23 | error | error | error | error | error | ok | ok |

Newer editions rejecting an older program:

- c11 program under c23 strict: error: initializing 'const char *' with an expression of type 'unsigned char[3]' converts between pointers to integer types where one is of the unique plain 'char' type and the other is not [-Werror,-Wpointer-sign]
- c11 program under c2y strict: error: initializing 'const char *' with an expression of type 'unsigned char[3]' converts between pointers to integer types where one is of the unique plain 'char' type and the other is not [-Werror,-Wpointer-sign]

## Language features

Each cell is lenient / strict (`-pedantic-errors`); one word means both agree. `warning` means accepted as an extension with a diagnostic.

| Feature | Edition | c89 | c95 | c99 | c11 | c17 | c23 | c2y | First diagnostic outside its edition |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| digraphs | c95 | error | ok | ok | ok | ok | ok | ok | error: expected ';' at end of declaration |
| line-comment | c99 | warning | warning | ok | ok | ok | ok | ok | warning: // comments are not allowed in this language [-Wcomment] |
| mixed-declarations | c99 | ok / error | ok / error | ok | ok | ok | ok | ok | error: mixing declarations and code is a C99 extension [-Werror,-Wdeclaration-after-statement] |
| for-declaration | c99 | warning / error | warning / error | ok | ok | ok | ok | ok | warning: GCC does not allow variable declarations in for loop initializers before C99 [-Wgcc-compat] |
| long-long | c99 | ok / error | ok / error | ok | ok | ok | ok | ok | error: 'long long' is an extension when C99 mode is not enabled [-Werror,-Wlong-long] |
| inline-function | c99 | error | error | ok | ok | ok | ok | ok | error: unknown type name 'inline' |
| designated-initializer | c99 | ok / error | ok / error | ok | ok | ok | ok | ok | error: designated initializers are a C99 feature [-Werror,-Wc99-designator] |
| compound-literal | c99 | ok / error | ok / error | ok | ok | ok | ok | ok | error: compound literals are a C99-specific feature [-Werror,-Wc99-extensions] |
| variable-length-array | c99 | ok / error | ok / error | ok | ok | ok | ok | ok | error: variable length arrays are a C99 feature [-Werror,-Wvla-extension] |
| flexible-array-member | c99 | ok / error | ok / error | ok | ok | ok | ok | ok | error: flexible array members are a C99 feature [-Werror,-Wc99-extensions] |
| restrict | c99 | error | error | ok | ok | ok | ok | ok | error: expected ')' |
| __func__ | c99 | ok | ok | ok | ok | ok | ok | ok |  |
| hex-float-constant | c99 | ok / error | ok / error | ok | ok | ok | ok | ok | error: hexadecimal floating constants are a C99 feature [-Werror,-Wc99-extensions] |
| _Static_assert | c11 | ok / error | ok / error | ok / error | ok | ok | ok | ok | error: '_Static_assert' is a C11 extension [-Werror,-Wc11-extensions] |
| _Generic | c11 | ok / error | ok / error | ok / error | ok | ok | ok | ok | error: '_Generic' is a C11 extension [-Werror,-Wc11-extensions] |
| _Alignas | c11 | ok / error | ok / error | ok / error | ok | ok | ok | ok | error: '_Alignas' is a C11 extension [-Werror,-Wc11-extensions] |
| _Noreturn | c11 | ok | ok | ok | ok | ok | ok | ok |  |
| anonymous-struct-union | c11 | ok / error | ok / error | ok / error | ok | ok | ok | ok | error: anonymous unions are a C11 extension [-Werror,-Wc11-extensions] |
| unicode-string-literals | c11 | error | error | error | ok | ok | ok | ok | error: use of undeclared identifier 'u' |
| _Atomic | c11 | ok / error | ok / error | ok / error | ok | ok | ok | ok | error: '_Atomic' is a C11 extension [-Werror,-Wc11-extensions] |
| _Thread_local | c11 | ok / error | ok / error | ok / error | ok | ok | ok | ok | error: '_Thread_local' is a C11 extension [-Werror,-Wc11-extensions] |
| bool-keyword | c23 | error | error | error | error | error | ok | ok | error: use of undeclared identifier 'bool' |
| nullptr | c23 | error | error | error | error | error | ok | ok | error: use of undeclared identifier 'nullptr' |
| constexpr | c23 | error | error | error | error | error | ok | ok | error: unknown type name 'constexpr' |
| typeof | c23 | error | error | error | error | error | ok | ok | warning: implicit declaration of function 'typeof' [-Wimplicit-function-declaration] |
| auto-type-inference | c23 | warning | warning | error | error | error | ok | ok | warning: type specifier missing, defaults to 'int' [-Wimplicit-int] |
| attributes | c23 | ok / error | ok / error | ok / error | ok / error | ok / error | ok | ok | error: [[]] attributes are a C23 extension [-Werror,-Wc23-extensions] |
| static_assert-no-message | c23 | error | error | error | error | error | ok | ok | error: expected parameter declarator |
| binary-literal | c23 | ok / error | ok / error | ok / error | ok / error | ok / error | ok | ok | error: binary integer literals are a C23 extension [-Werror,-Wc23-extensions] |
| digit-separator | c23 | error | error | error | error | error | ok | ok | error: expected ';' at end of declaration |
| _BitInt | c23 | warning / error | warning / error | warning / error | warning / error | warning / error | ok | ok | warning: '_BitInt' suffix for literals is a C23 extension [-Wc23-extensions] |
| enum-fixed-type | c23 | ok / error | ok / error | ok / error | ok / error | ok / error | ok | ok | error: enumeration types with a fixed underlying type are a C23 extension [-Werror,-Wc23-extensions] |
| empty-initializer | c23 | ok / error | ok / error | ok / error | ok / error | ok / error | ok | ok | error: use of an empty initializer is a C23 extension [-Werror,-Wc23-extensions] |
| #embed | c23 | warning / error | warning / error | warning / error | warning / error | warning / error | ok | ok | warning: #embed is a C23 extension [-Wc23-extensions] |
| #elifdef | c23 | warning / error | warning / error | warning / error | warning / error | warning / error | ok | ok | warning: use of a '#elifdef' directive is a C23 extension [-Wc23-extensions] |
| unreachable | c23 | warning | warning | error | error | error | ok | ok | warning: implicit declaration of function 'unreachable' [-Wimplicit-function-declaration] |
| label-before-declaration | c23 | warning / error | warning / error | warning / error | warning / error | warning / error | ok | ok | warning: label followed by a declaration is a C23 extension [-Wc23-extensions] |
| K&R-definition (removed) | until c17 | warning | warning | warning | warning | warning | error | error | warning: a function definition without a prototype is deprecated in all versions of C and is not supported in C23 [-Wdeprecated-non-prototype] |
| f() accepts arguments (removed) | until c17 | warning / error | warning / error | warning / error | warning / error | warning / error | error | error | warning: passing arguments to 'g' without a prototype is deprecated in all versions of C and is not supported in C23 [-Wdeprecated-non-prototype] |
| _Countof | c2y | ok / error | ok / error | ok / error | ok / error | ok / error | ok / error | ok | error: '_Countof' is a C2y extension [-Werror,-Wc2y-extensions] |
| 0o-octal-prefix | c2y | ok / error | ok / error | ok / error | ok / error | ok / error | ok / error | ok | error: octal integer literals are a C2y extension [-Werror,-Wc2y-extensions] |
| if-declaration | c2y | error | error | error | error | error | error | error | error: expected expression |

## C library

Compiled, linked and run in the listed edition without `-pedantic-errors`. When a function is undeclared, the probe is retried with `#define _DEFAULT_SOURCE 1` to tell a hidden declaration from a missing function.

| Facility | Edition | Result | Detail |
| --- | --- | --- | --- |
| clock() | c89 | link error | warning: 'clock' is deprecated: WASI lacks process-associated clocks; to enable emulation of the `clock` function using the wall clock, which isn't sensitive to whether the program is running or suspended, compile with -D_WASI_EMULATED_PROCESS_CLOCKS and link with -lwasi-emulated-process-clocks [-Wdeprecated-declarations] |
| time() | c89 | works | exit 0; "1" |
| setjmp/longjmp | c89 | error | /usr/include/wasm32-wasip1/setjmp.h:13:2: error: Setjmp/longjmp support requires Exception handling support, which is [not yet standardized](https://github.com/WebAssembly/proposals?tab=readme-ov-file#phase-3---implementation-phase-cg--wg). To enable it, compile with `-mllvm -wasm-enable-sjlj` and use an engine that implements the Exception handling proposal. |
| signal/raise | c89 | error | /usr/include/wasm32-wasip1/signal.h:2:2: error: "wasm lacks signal support; to enable minimal signal emulation, compile with -D_WASI_EMULATED_SIGNAL and link with -lwasi-emulated-signal" |
| getenv | c89 | works | exit 0; "no HOME" |
| system | c89 | link error | wasm-ld: error: main.o: undefined symbol: system |
| fopen (no folder) | c89 | works | exit 0; "cannot open" |
| tmpfile | c89 | link error | warning: 'tmpfile' is deprecated: tmpfile is not defined on WASI [-Wdeprecated-declarations] |
| rand/srand | c89 | works | exit 0; "1" |
| setlocale | c89 | works | exit 0; "locale set" |
| localtime | c89 | works | exit 0; "70" |
| printf %Lf (long double) | c89 | trapped | RuntimeError: unreachable; stderr: Support for formatting long double values is currently disabled. To enable it, add -lc-printscan-long-double to the link command. |
| assert failure | c89 | trapped | RuntimeError: unreachable; stderr: Assertion failed: 1 == 2 (main.c: main: 5) |
| <iso646.h> | c95 | works | exit 0; "1" |
| <wctype.h> iswalpha | c95 | works | exit 0; "1" |
| <complex.h> | c99 | works | exit 0; "0.0+2.0i" |
| <tgmath.h> | c99 | works | exit 0; "1.5" |
| <fenv.h> rounding | c99 | works | exit 0; "1" |
| <inttypes.h> strtoimax | c99 | works | exit 0; "-123" |
| <wchar.h> wide output | c99 | works | exit 0; "3" |
| printf %a | c99 | works | exit 0; "0x1p+0" |
| math fma/round/cbrt | c99 | works | exit 0; "7.0 3.0 3.0" |
| <threads.h> | c11 | link error | wasm-ld: error: main.o: undefined symbol: thrd_create |
| __STDC_NO_THREADS__ | c11 | info | exit 0; "not defined" |
| <uchar.h> c16rtomb | c11 | works | exit 0; "1" |
| aligned_alloc | c11 | works | exit 0; "1" |
| timespec_get | c11 | works | exit 0; "1" |
| quick_exit | c11 | works | exit 0; "bye" |
| Annex K (bounds-checked) | c11 | info | exit 0; "not available" |
| <stdbit.h> | c23 | error | fatal error: 'stdbit.h' file not found |
| printf %b | c23 | differs | exit 0; "" |
| strtol binary prefix | c23 | differs | exit 0; "0" |
| strdup | c23 | works | exit 0; "citron" |
| strndup | c23 | works with _DEFAULT_SOURCE | without it: error: use of undeclared identifier 'strndup'; did you mean 'strdup'?; with _DEFAULT_SOURCE: exit 0; "cit" |
| memccpy | c23 | works with _DEFAULT_SOURCE | without it: error: use of undeclared identifier 'memccpy'; did you mean 'memcpy'?; with _DEFAULT_SOURCE: exit 0; "ab;" |
| memset_explicit | c23 | error | error: use of undeclared identifier 'memset_explicit' |
| gmtime_r | c23 | works with _DEFAULT_SOURCE | without it: error: use of undeclared identifier 'gmtime_r'; did you mean 'gmtime'?; with _DEFAULT_SOURCE: exit 0; "1" |
| timegm | c23 | works with _DEFAULT_SOURCE | without it: error: use of undeclared identifier 'timegm'; did you mean 'time_t'?; with _DEFAULT_SOURCE: exit 0; "86400" |
| free_sized | c23 | error | error: use of undeclared identifier 'free_sized' |
| memalignment | c23 | error | error: use of undeclared identifier 'memalignment' |
| strfromd | c23 | error | error: use of undeclared identifier 'strfromd' |
| <stdckdint.h> | c23 | works | exit 0; "1" |
| INT_WIDTH (limits.h) | c23 | works | exit 0; "32" |
| __STDC_VERSION_STDIO_H__ | c23 | differs | exit 0; "not defined" |

