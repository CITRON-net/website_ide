// Cases for scripts/standards.mjs: one small program per language feature or
// library facility, tagged with the C edition that introduced it.
//
// `top` goes before main, `body` inside it. A feature must compile with no
// diagnostic in its own edition under -pedantic-errors, a removed feature
// must still compile in C17 and fail in C23 (both checked by the script).
// C2y cases are informational: Clang 21 implements only part of the draft.

/** Editions tested, oldest first, as the -std value the profile passes. */
export const STANDARDS = ["c89", "iso9899:199409", "c99", "c11", "c17", "c23", "c2y"];

/** Short column names for the report. */
export const LABELS = { "iso9899:199409": "c95" };

/** Language features: compiled under every edition, lenient and strict. */
export const FEATURES = [
  // C95 (Amendment 1)
  { id: "digraphs", since: "iso9899:199409", body: "int a<:2:> = <%1, 2%>; (void)a;" },
  // C99
  { id: "line-comment", since: "c99", top: "// a line comment", body: "" },
  { id: "mixed-declarations", since: "c99", body: "int a = 1; a += 1; int b = a; (void)b;" },
  { id: "for-declaration", since: "c99", body: "for (int i = 0; i < 2; ++i) { (void)i; }" },
  { id: "long-long", since: "c99", body: "long long big = 1LL << 40; (void)big;" },
  { id: "inline-function", since: "c99", top: "static inline int one(void) { return 1; }", body: "(void)one();" },
  { id: "designated-initializer", since: "c99", body: "struct { int x, y; } p = { .y = 1 }; (void)p;" },
  { id: "compound-literal", since: "c99", body: "int *p = (int[]){ 1, 2 }; (void)p;" },
  { id: "variable-length-array", since: "c99", body: "int n = 3; int a[n]; a[0] = 0; (void)a;" },
  { id: "flexible-array-member", since: "c99", top: "struct bag { int count; int items[]; };", body: "(void)sizeof(struct bag);" },
  { id: "restrict", since: "c99", top: "static void f(int *restrict p) { (void)p; }", body: "f(0);" },
  { id: "__func__", since: "c99", body: "(void)__func__;" },
  { id: "hex-float-constant", since: "c99", body: "double d = 0x1.8p1; (void)d;" },
  // C11
  { id: "_Static_assert", since: "c11", top: '_Static_assert(1, "ok");', body: "" },
  { id: "_Generic", since: "c11", body: "int kind = _Generic(1.0, double: 1, default: 0); (void)kind;" },
  { id: "_Alignas", since: "c11", body: "_Alignas(16) char c = 0; (void)c;" },
  { id: "_Noreturn", since: "c11", top: "_Noreturn static void stop(void) { for (;;) {} }", body: "if (0) stop();" },
  { id: "anonymous-struct-union", since: "c11", top: "struct s { union { int i; float f; }; };", body: "struct s v = { .i = 1 }; (void)v.i;" },
  { id: "unicode-string-literals", since: "c11", body: 'const unsigned short *s = (const unsigned short *)u"x"; (void)s;' },
  { id: "_Atomic", since: "c11", body: "_Atomic int counter = 0; counter += 1; if (counter != 1) return 1;" },
  { id: "_Thread_local", since: "c11", top: "static _Thread_local int per_thread;", body: "per_thread = 1;" },
  // C23
  { id: "bool-keyword", since: "c23", body: "bool b = true; (void)b;" },
  { id: "nullptr", since: "c23", body: "int *p = nullptr; (void)p;" },
  { id: "constexpr", since: "c23", top: "constexpr int size = 4;", body: "int a[size]; a[0] = 0; (void)a;" },
  { id: "typeof", since: "c23", body: "int x = 1; typeof(x) y = x; (void)y;" },
  { id: "auto-type-inference", since: "c23", body: "auto x = 1.5; (void)x;" },
  { id: "attributes", since: "c23", top: "[[nodiscard]] static int f(void) { return 1; }", body: "[[maybe_unused]] int unused = f();" },
  { id: "static_assert-no-message", since: "c23", top: "static_assert(1);", body: "" },
  { id: "binary-literal", since: "c23", body: "int b = 0b1010; (void)b;" },
  { id: "digit-separator", since: "c23", body: "int m = 1'000'000; (void)m;" },
  { id: "_BitInt", since: "c23", body: "unsigned _BitInt(24) w = 0xFFFFFFuwb; (void)w;" },
  { id: "enum-fixed-type", since: "c23", top: "enum small : unsigned char { a, b };", body: "enum small s = b; (void)s;" },
  { id: "empty-initializer", since: "c23", body: "int a[3] = {}; (void)a;" },
  { id: "#embed", since: "c23", files: { "data.h": "AB" }, top: 'static const unsigned char data[] = {\n#embed "data.h"\n};', body: "(void)data;" },
  { id: "#elifdef", since: "c23", top: "#ifdef NOT_DEFINED\n#elifdef __STDC__\n#endif", body: "" },
  { id: "unreachable", since: "c23", top: "#include <stddef.h>", body: "if (0) unreachable();" },
  { id: "label-before-declaration", since: "c23", body: "goto here; here: int x = 1; (void)x;" },
  // C23 removals: valid before C23, rejected by C23
  { id: "K&R-definition (removed)", until: "c17", top: "static int add(a, b) int a; int b; { return a + b; }", body: "(void)add(1, 2);" },
  { id: "f() accepts arguments (removed)", until: "c17", top: "static int g();\nstatic int call(void) { return g(1); }\nstatic int g(int x) { return x; }", body: "(void)call();" },
  // C2y working draft (Clang 21 only partly implements it)
  { id: "_Countof", since: "c2y", body: "int a[5]; (void)a; (void)_Countof(a);" },
  { id: "0o-octal-prefix", since: "c2y", body: "int o = 0o17; (void)o;" },
  { id: "if-declaration", since: "c2y", body: "if (int x = 1; x) { (void)x; }" },
];

/**
 * Library facilities, compiled, linked and run in their own edition. `expect`
 * is the exact stdout when they work; a link or run failure is a library gap.
 */
export const LIBRARY = [
  // C89 facilities that need host support
  { id: "clock()", std: "c89", top: "#include <time.h>", body: 'printf("%d\\n", clock() != (clock_t)-1);', expect: "1\n" },
  { id: "time()", std: "c89", top: "#include <time.h>", body: 'printf("%d\\n", time(0) > 0);', expect: "1\n" },
  { id: "setjmp/longjmp", std: "c89", top: "#include <setjmp.h>\nstatic jmp_buf env;", body: 'if (setjmp(env) == 0) longjmp(env, 1); else puts("jumped");', expect: "jumped\n" },
  { id: "signal/raise", std: "c89", top: "#include <signal.h>\nstatic void on(int s) { (void)s; }", body: 'signal(SIGINT, on); puts(raise(SIGINT) == 0 ? "raised" : "failed");', expect: "raised\n" },
  { id: "getenv", std: "c89", top: "#include <stdlib.h>", body: 'puts(getenv("HOME") == 0 ? "no HOME" : "HOME set");', expect: "no HOME\n" },
  { id: "system", std: "c89", top: "#include <stdlib.h>", body: 'printf("%d\\n", system(0));', expect: "0\n" },
  { id: "fopen (no folder)", std: "c89", body: 'puts(fopen("notes.txt", "w") == 0 ? "cannot open" : "opened");', expect: "cannot open\n" },
  { id: "tmpfile", std: "c89", body: 'puts(tmpfile() == 0 ? "no tmpfile" : "tmpfile");', expect: "tmpfile\n" },
  { id: "rand/srand", std: "c89", top: "#include <stdlib.h>", body: 'srand(1); printf("%d\\n", rand() >= 0);', expect: "1\n" },
  { id: "setlocale", std: "c89", top: "#include <locale.h>", body: 'puts(setlocale(LC_ALL, "") ? "locale set" : "no locale");', expect: "locale set\n" },
  { id: "localtime", std: "c89", top: "#include <time.h>", body: "time_t t = 0; struct tm *tm = localtime(&t); printf(\"%d\\n\", tm ? tm->tm_year : -1);", expect: "70\n" },
  { id: "printf %Lf (long double)", std: "c89", body: 'printf("%.1Lf\\n", 1.5L);', expect: "1.5\n" },
  { id: "assert failure", std: "c89", top: "#include <assert.h>", body: "assert(1 == 2);", expect: null },
  // C95
  { id: "<iso646.h>", std: "iso9899:199409", top: "#include <iso646.h>", body: 'int a = 1, b = 0; printf("%d\\n", a and not b);', expect: "1\n" },
  { id: "<wctype.h> iswalpha", std: "iso9899:199409", top: "#include <wctype.h>", body: 'printf("%d\\n", iswalpha(L\'x\') != 0);', expect: "1\n" },
  // C99
  { id: "<complex.h>", std: "c99", top: "#include <complex.h>", body: "double complex z = csqrt(-4.0); printf(\"%.1f%+.1fi\\n\", creal(z), cimag(z));", expect: "0.0+2.0i\n" },
  { id: "<tgmath.h>", std: "c99", top: "#include <tgmath.h>", body: 'printf("%.1f\\n", (double)sqrt(2.25f));', expect: "1.5\n" },
  { id: "<fenv.h> rounding", std: "c99", top: "#include <fenv.h>", body: 'printf("%d\\n", fegetround() == FE_TONEAREST);', expect: "1\n" },
  { id: "<inttypes.h> strtoimax", std: "c99", top: "#include <inttypes.h>", body: 'printf("%" PRIdMAX "\\n", strtoimax("-123", 0, 10));', expect: "-123\n" },
  { id: "<wchar.h> wide output", std: "c99", top: "#include <wchar.h>", body: 'printf("%zu\\n", wcslen(L"abc"));', expect: "3\n" },
  { id: "printf %a", std: "c99", body: 'printf("%a\\n", 1.0);', expect: "0x1p+0\n" },
  { id: "math fma/round/cbrt", std: "c99", top: "#include <math.h>", body: 'printf("%.1f %.1f %.1f\\n", fma(2.0, 3.0, 1.0), round(2.5), cbrt(27.0));', expect: "7.0 3.0 3.0\n" },
  // C11
  { id: "<threads.h>", std: "c11", top: "#include <threads.h>\nstatic int work(void *a) { (void)a; return 0; }", body: 'thrd_t t; printf("%d\\n", thrd_create(&t, work, 0) == thrd_success);', expect: "1\n" },
  { id: "__STDC_NO_THREADS__", std: "c11", body: '#ifdef __STDC_NO_THREADS__\nputs("defined");\n#else\nputs("not defined");\n#endif', expect: null },
  { id: "<uchar.h> c16rtomb", std: "c11", top: "#include <uchar.h>\n#include <limits.h>", body: 'char out[MB_LEN_MAX]; mbstate_t st = {0}; printf("%zu\\n", c16rtomb(out, 0x41, &st));', expect: "1\n" },
  { id: "aligned_alloc", std: "c11", top: "#include <stdlib.h>\n#include <stdint.h>", body: 'void *p = aligned_alloc(64, 64); printf("%d\\n", p && (uintptr_t)p % 64 == 0); free(p);', expect: "1\n" },
  { id: "timespec_get", std: "c11", top: "#include <time.h>", body: 'struct timespec ts; printf("%d\\n", timespec_get(&ts, TIME_UTC) == TIME_UTC);', expect: "1\n" },
  { id: "quick_exit", std: "c11", top: "#include <stdlib.h>\nstatic void bye(void) { puts(\"bye\"); }", body: "at_quick_exit(bye); quick_exit(0);", expect: "bye\n" },
  { id: "Annex K (bounds-checked)", std: "c11", body: '#ifdef __STDC_LIB_EXT1__\nputs("available");\n#else\nputs("not available");\n#endif', expect: null },
  // C23
  { id: "<stdbit.h>", std: "c23", top: "#include <stdbit.h>", body: 'printf("%u\\n", stdc_count_ones(0xF0u));', expect: "4\n" },
  { id: "printf %b", std: "c23", body: 'printf("%b\\n", 10u);', expect: "1010\n" },
  { id: "strtol binary prefix", std: "c23", top: "#include <stdlib.h>", body: 'printf("%ld\\n", strtol("0b101", 0, 0));', expect: "5\n" },
  { id: "strdup", std: "c23", top: "#include <string.h>\n#include <stdlib.h>", body: 'char *s = strdup("citron"); puts(s); free(s);', expect: "citron\n" },
  { id: "strndup", std: "c23", top: "#include <string.h>\n#include <stdlib.h>", body: 'char *s = strndup("citron", 3); puts(s); free(s);', expect: "cit\n" },
  { id: "memccpy", std: "c23", top: "#include <string.h>", body: 'char d[8] = {0}; memccpy(d, "ab;cd", \';\', 8); puts(d);', expect: "ab;\n" },
  { id: "memset_explicit", std: "c23", top: "#include <string.h>", body: 'char d[4] = "abc"; memset_explicit(d, 0, sizeof d); printf("%d\\n", d[0]);', expect: "0\n" },
  { id: "gmtime_r", std: "c23", top: "#include <time.h>", body: 'struct tm tm; time_t t = 86400; printf("%d\\n", gmtime_r(&t, &tm) == &tm && tm.tm_mday == 2);', expect: "1\n" },
  { id: "timegm", std: "c23", top: "#include <time.h>", body: 'struct tm tm = { .tm_year = 70, .tm_mon = 0, .tm_mday = 2 }; printf("%lld\\n", (long long)timegm(&tm));', expect: "86400\n" },
  { id: "free_sized", std: "c23", top: "#include <stdlib.h>", body: 'void *p = malloc(8); free_sized(p, 8); puts("freed");', expect: "freed\n" },
  { id: "memalignment", std: "c23", top: "#include <stdlib.h>", body: 'static _Alignas(16) char c[16]; printf("%d\\n", memalignment(c) >= 16);', expect: "1\n" },
  { id: "strfromd", std: "c23", top: "#include <stdlib.h>", body: 'char b[16]; strfromd(b, sizeof b, "%.2f", 1.5); puts(b);', expect: "1.50\n" },
  { id: "<stdckdint.h>", std: "c23", top: "#include <stdckdint.h>\n#include <limits.h>", body: 'int r; printf("%d\\n", ckd_mul(&r, INT_MAX, 2));', expect: "1\n" },
  { id: "INT_WIDTH (limits.h)", std: "c23", top: "#include <limits.h>", body: 'printf("%d\\n", INT_WIDTH);', expect: "32\n" },
  { id: "__STDC_VERSION_STDIO_H__", std: "c23", body: '#ifdef __STDC_VERSION_STDIO_H__\nputs("defined");\n#else\nputs("not defined");\n#endif', expect: "defined\n" },
];

/** Builds the files of one program from a case; `define` precedes every include. */
export function program({ define = "", top = "", body = "", files = {} }) {
  const prefix = define ? `#define ${define}\n` : "";
  const main = `${prefix}#include <stdio.h>\n${top}\n\nint main(void) {\n${body}\nreturn 0;\n}\n`;
  return { "main.c": main, ...files };
}
