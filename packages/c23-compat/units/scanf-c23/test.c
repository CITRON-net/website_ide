/* Test for unit "scanf-c23" (C23 7.23.6.2 and 7.31.2.2).
 *
 * 1. The C23 additions: b, 0b for i, and wN and wfN for every width with
 *    every integer conversion and n, each checked to write exactly its type.
 *    Unit "inttypes-binary" tests the SCNb macros.
 * 2. wN and wfN with d, i, o, u, x and X read exactly what the C library reads
 *    with hh, h, no modifier and ll, on 46 inputs with and without a field
 *    width, suppressed or not: same return value, same stored bytes, same %n
 *    count. The C library is the reference for this unit's integer reading.
 *    %i and %b agree on every input with a 0b prefix.
 * 3. Every function: scanf and wscanf on an empty standard input, fscanf and
 *    fwscanf on a memory stream (where the next conversion must start where
 *    the C23 one stopped), sscanf, swscanf and the v forms; conversions the C
 *    library reads mixed in, numbered arguments, '*', %n, %%, a scanset longer
 *    than the engine's buffer, and POSIX's 'm'.
 * 4. Return values: EOF for an input failure before the first assignment, the
 *    count after a matching failure, and invalid formats.
 *
 * crosscheck.c compares b, 0b for i, wN and wfN with glibc.
 * Clang 21 does not know the wN and wfN modifiers yet (llvm-project pull
 * request 199991), so -Wformat is turned off where they appear.
 * SPDX-License-Identifier: MIT-0 */
#define _POSIX_C_SOURCE 200809L /* fmemopen, and 'm' in scanf */
#include <errno.h>
#include <inttypes.h>
#include <limits.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

/* C23's prototypes, unchanged by the replacement. */
static_assert(_Generic(&scanf, int (*)(const char *, ...): 1, default: 0));
static_assert(_Generic(&fscanf, int (*)(FILE *, const char *, ...): 1, default: 0));
static_assert(_Generic(&sscanf, int (*)(const char *, const char *, ...): 1, default: 0));
static_assert(_Generic(&vscanf, int (*)(const char *, va_list): 1, default: 0));
static_assert(_Generic(&vfscanf, int (*)(FILE *, const char *, va_list): 1, default: 0));
static_assert(_Generic(&vsscanf, int (*)(const char *, const char *, va_list): 1, default: 0));
static_assert(_Generic(&wscanf, int (*)(const wchar_t *, ...): 1, default: 0));
static_assert(_Generic(&fwscanf, int (*)(FILE *, const wchar_t *, ...): 1, default: 0));
static_assert(_Generic(&swscanf, int (*)(const wchar_t *, const wchar_t *, ...): 1, default: 0));
static_assert(_Generic(&vwscanf, int (*)(const wchar_t *, va_list): 1, default: 0));
static_assert(_Generic(&vfwscanf, int (*)(FILE *, const wchar_t *, va_list): 1, default: 0));
static_assert(_Generic(&vswscanf, int (*)(const wchar_t *, const wchar_t *, va_list): 1, default: 0));

static int failures;
#define EXPECT(condition, ...)            \
  do {                                    \
    if (!(condition)) {                   \
      printf("FAIL line %d: ", __LINE__); \
      printf(__VA_ARGS__);                \
      printf("\n");                       \
      failures++;                         \
    }                                     \
  } while (0)

/* An object with guard bytes on both sides, to see how much a conversion
 * writes. */
typedef struct {
  unsigned char before[8];
  unsigned char value[8];
  unsigned char after[8];
} guarded;
static void fill(guarded *g) { memset(g, 0xA5, sizeof *g); }
static int written(const guarded *g) {
  int n = 0;
  for (int i = 0; i < 8; i++) n += g->value[i] != 0xA5;
  for (int i = 0; i < 8; i++) EXPECT(g->before[i] == 0xA5 && g->after[i] == 0xA5, "guard bytes changed");
  return n;
}

static const char *const inputs[] = {
    "0", "1", "-1", "+5", "  42", "007", "08", "0x1F", "0X", "0x", "0xg", "-0x10", "+", "-", "+z",
    "abc", "", "127", "128", "-129", "255", "256", "32767", "32768", "65535", "65536",
    "2147483647", "2147483648", "-2147483649", "4294967295", "4294967296", "9223372036854775807",
    "9223372036854775808", "18446744073709551615", "18446744073709551616",
    "-18446744073709551616", "99999999999999999999999", "1e5", "12abc", "  \t\n 77", "0b101",
    "077777777777777777777777", "-0", "0x8000000000000000", "fF", "z9"};

#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat"
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
/* 2: "%<width><w>c%n" against "%<width><classic>c%n" on every input. */
static int compare_with_classic(const char *w, const char *classic, int size) {
  static const char conversions[] = "diouxX";
  static const char *const widths[] = {"", "3", "*"};
  int compared = 0;
  for (size_t i = 0; i < sizeof inputs / sizeof inputs[0]; i++) {
    for (int c = 0; c < 6; c++) {
      if (conversions[c] == 'i' && strpbrk(inputs[i], "bB") != nullptr) continue;
      for (int wi = 0; wi < 3; wi++) {
        char a[32], b[32];
        bool suppress = wi == 2;
        snprintf(a, sizeof a, "%%%s%s%c%%n", suppress ? "*" : widths[wi], w, conversions[c]);
        snprintf(b, sizeof b, "%%%s%s%c%%n", suppress ? "*" : widths[wi], classic, conversions[c]);
        guarded x, y;
        fill(&x);
        fill(&y);
        int nx = -1, ny = -1;
        errno = 0;
        int rx = suppress ? sscanf(inputs[i], a, &nx) : sscanf(inputs[i], a, x.value, &nx);
        int ex = errno;
        errno = 0;
        int ry = suppress ? sscanf(inputs[i], b, &ny) : sscanf(inputs[i], b, y.value, &ny);
        int ey = errno;
        EXPECT(rx == ry && nx == ny && memcmp(&x, &y, sizeof x) == 0 && (ex == ERANGE) == (ey == ERANGE),
               "\"%s\": %s gives %d n=%d errno %d, %s gives %d n=%d errno %d", inputs[i], a, rx, nx, ex,
               b, ry, ny, ey);
        if (!suppress && rx == 1) EXPECT(written(&x) <= size, "%s wrote more than %d bytes", a, size);
        compared++;
      }
    }
  }
  return compared;
}
#pragma GCC diagnostic pop

static int my_vsscanf(const char *s, const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vsscanf(s, format, ap);
  va_end(ap);
  return result;
}
static int my_vfscanf(FILE *f, const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vfscanf(f, format, ap);
  va_end(ap);
  return result;
}
static int my_vscanf(const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vscanf(format, ap);
  va_end(ap);
  return result;
}
static int my_vswscanf(const wchar_t *s, const wchar_t *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vswscanf(s, format, ap);
  va_end(ap);
  return result;
}
static int my_vfwscanf(FILE *f, const wchar_t *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vfwscanf(f, format, ap);
  va_end(ap);
  return result;
}
static int my_vwscanf(const wchar_t *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vwscanf(format, ap);
  va_end(ap);
  return result;
}

int main(void) {
  int r;
  /* 1. The additions. */
  static const char *const binary[] = {"101", "0b101", "0B11", "-101", "+0b1", "  110x", "0b",
                                       "0b2", "0bz", "2", "-", "1111111111111111111111111111111111",
                                       "0", "00b1", "b1", ""};
  for (size_t i = 0; i < sizeof binary / sizeof binary[0]; i++) {
    unsigned u = 99;
    int n = -1, j = 99, nj = -1;
    r = sscanf(binary[i], "%b%n", &u, &n);
    int ri = sscanf(binary[i], "%i%n", &j, &nj);
    printf("%%b \"%s\": %d, %u, read %d | %%i: %d, %d, read %d\n", binary[i], r, u, n, ri, j, nj);
    if (strpbrk(binary[i], "bB") != nullptr && binary[i][0] != 'b')
      EXPECT(r == ri && n == nj && (r != 1 || (int)u == j), "%%i and %%b differ on \"%s\"", binary[i]);
  }
  unsigned u = 0;
  r = sscanf("0b101", "%3b", &u);
  printf("%%3b of 0b101: %d %u; ", r, u);
  u = 7;
  r = sscanf("0b1", "%2b", &u);
  printf("%%2b of 0b1: %d %u\n", r, u);
  int i = 0;
  static const char *const for_i[] = {"0b1010", "-0B11", "0x1f", "017", "19"};
  printf("%%i:");
  for (size_t k = 0; k < sizeof for_i / sizeof for_i[0]; k++) {
    r = sscanf(for_i[k], "%i", &i);
    printf(" %s=%d", for_i[k], i);
  }
  printf("\n");

  struct {
    unsigned char hh;
    unsigned short h;
    unsigned long l;
    unsigned long long ll;
    uintmax_t j;
    size_t z;
    ptrdiff_t t;
  } t = {};
  r = sscanf("11111111 1111111111111111 101 1111111111111111111111111111111111111111111111111111111111111111 10 11 -1",
                 "%hhb %hb %lb %llb %jb %zb %tb", &t.hh, &t.h, &t.l, &t.ll, &t.j, &t.z, &t.t);
  printf("lengths: %d %u %u %lu %llu %ju %zu %td\n", r, t.hh, t.h, t.l, t.ll, t.j, t.z, t.t);

#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat"
  int8_t w8;
  int16_t w16;
  int32_t w32;
  int64_t w64;
  int_fast8_t wf8;
  int_fast16_t wf16;
  int_fast32_t wf32;
  int_fast64_t wf64;
  r = sscanf("-128 0x7fff 0b101 1777777777777777777777 300 -2 0b11 ffffffffffffffff",
             "%w8d %w16x %w32i %w64o %wf8u %wf16i %wf32b %wf64x", &w8, &w16, &w32, &w64, &wf8, &wf16,
             &wf32, &wf64);
  printf("wN, wfN: %d %d %d %d %lld %d %d %d %lld\n", r, w8, w16, (int)w32, (long long)w64, wf8, wf16,
         (int)wf32, (long long)wf64);
  r = sscanf("abcdefgh", "a%w8nbc%w16nd%w32nef%w64ng%wf8nh%wf16n%wf32n%wf64n", &w8, &w16, &w32, &w64,
             &wf8, &wf16, &wf32, &wf64);
  printf("wNn: %d %d %d %d %lld %d %d %d %lld\n", r, w8, w16, (int)w32, (long long)w64, wf8, wf16,
         (int)wf32, (long long)wf64);
  for (const char *const *bad = (const char *const[]){"%w7d", "%w0d", "%w08d", "%w128d", "%w32f",
                                                      "%w32s", "%wd", "%mb", "%Li", nullptr};
       *bad != nullptr; bad++) {
    int value = 5;
    r = sscanf("1", *bad, &value);
    printf("invalid \"%s\": %d, %d\n", *bad, r, value);
  }
  int before = 0;
  r = sscanf("12 34", "%d %w7d", &before, &i);
  printf("invalid after one assignment: %d\n", r);

  /* 2. */
  int compared = 0;
  compared += compare_with_classic("w8", "hh", 1);
  compared += compare_with_classic("w16", "h", 2);
  compared += compare_with_classic("w32", "", 4);
  compared += compare_with_classic("w64", "ll", 8);
  compared += compare_with_classic("wf8", "hh", 1);
  compared += compare_with_classic("wf16", "h", 2);
  compared += compare_with_classic("wf32", "", 4);
  compared += compare_with_classic("wf64", "ll", 8);
  printf("wN and wfN against hh, h, none and ll: %d conversions compared\n", compared);
#pragma GCC diagnostic pop

  /* 3. Every function, with the C library's conversions mixed in. */
  char word[16] = "", letters[8] = "", set[16] = "";
  double d = 0;
  void *p = nullptr;
  int n1 = -1, n2 = -1;
  unsigned b = 0;
  r = sscanf("  word 0b11:2.5 xyz% abc 0x10 tail", "%s %i:%lf %n%3c%% %[a-c] %p%n", word, &i, &d, &n1,
             letters, set, &p, &n2);
  printf("sscanf mixed: %d \"%s\" %d %g %d \"%.3s\" \"%s\" %p %d\n", r, word, i, d, n1, letters, set, p, n2);
  r = sscanf("7 0b110 x", "%2$i %1$b %3$c", &b, &i, letters);
  printf("numbered: %d %u %d %c\n", r, b, i, letters[0]);
  r = sscanf("0b1 22 0b11", "%*i %*d %b", &b);
  printf("suppressed: %d %u\n", r, b);
  /* A scanset of 250 characters: letters c to z, repeated. */
  char long_set[300] = "%[";
  for (int k = 0; k < 250; k++) long_set[2 + k] = (char)('c' + k % 24);
  strcpy(long_set + 252, "]%b");
  r = sscanf("zzz101", long_set, word, &b);
  printf("long scanset: %d \"%s\" %u\n", r, word, b);
  char *allocated = nullptr;
  r = sscanf("dynamic 0b1", "%ms %b", &allocated, &b);
  printf("m: %d \"%s\" %u\n", r, allocated != nullptr ? allocated : "(null)", b);
  free(allocated);
  r = my_vsscanf("0b111 rest", "%b %s", &b, word);
  printf("vsscanf: %d %u %s\n", r, b, word);

  char stream_text[] = "0b1012 next 0B11 0b";
  FILE *f = fmemopen(stream_text, strlen(stream_text), "r");
  r = fscanf(f, "%b%s", &b, word);
  printf("fscanf: %d %u \"%s\" (the next conversion starts where b stopped)\n", r, b, word);
  r = my_vfscanf(f, "%s %i", word, &i);
  printf("vfscanf: %d \"%s\" %d\n", r, word, i);
  r = fscanf(f, "%i", &i);
  printf("fscanf at \"0b\" then end: %d\n", r);
  r = fscanf(f, "%b", &b);
  printf("fscanf at end: %d\n", r);
  fclose(f);
  r = scanf("%b", &b);
  printf("scanf, empty input: %d\n", r);
  r = my_vscanf("%i", &i);
  printf("vscanf, empty input: %d\n", r);

  wchar_t wword[16];
  r = swscanf(L"  0b110 wide 7", L"%i %ls %b", &i, wword, &b);
  printf("swscanf: %d %d \"%ls\" %u\n", r, i, wword, b);
  r = my_vswscanf(L"0B1:x", L"%b:%lc", &b, wword);
  printf("vswscanf: %d %u %lc\n", r, b, (wint_t)wword[0]);
  char wide_text[] = "0b11 0b100";
  f = fmemopen(wide_text, strlen(wide_text), "r");
  r = fwscanf(f, L"%b", &b);
  printf("fwscanf: %d %u, ", r, b);
  r = my_vfwscanf(f, L"%i", &i);
  printf("vfwscanf: %d %d\n", r, i);
  fclose(f);
  r = wscanf(L"%b", &b);
  printf("wscanf, empty input: %d\n", r);
  r = my_vwscanf(L"%i", &i);
  printf("vwscanf, empty input: %d\n", r);

  /* 4. Return values. */
  static const struct {
    const char *input, *format;
  } returns[] = {
      {"", "%b"},          {"   ", "%b"},          {"x1", "y%b"},      {"", "y%b"},
      {"1 1 x", "%b %b %b"}, {"1", "%b %b"}, {"1 x", "%b %d"}, {"", "%b%d"}, {"5", "%*b %b"},
  };
  for (size_t k = 0; k < sizeof returns / sizeof returns[0]; k++) {
    unsigned x = 0, y = 0, z = 0;
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
#pragma GCC diagnostic ignored "-Wformat-extra-args"
    r = sscanf(returns[k].input, returns[k].format, &x, &y, &z);
#pragma GCC diagnostic pop
    printf("\"%s\" with \"%s\": %d\n", returns[k].input, returns[k].format, r);
  }
  printf("%d failures\n", failures);
  return 0;
}
