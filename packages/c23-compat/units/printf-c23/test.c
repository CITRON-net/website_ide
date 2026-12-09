/* Test for unit "printf-c23" (C23 7.23.1, 7.23.6.1 and 7.31.2.1).
 *
 * 1. The C23 examples: b, B and the # flag, wN and wfN for every width, %wNn
 *    and _PRINTF_NAN_LEN_MAX. Unit "inttypes-binary" tests the PRIb and PRIB
 *    macros.
 * 2. wN and wfN with d, i, o, u, x and X print exactly what the C library
 *    prints with hh, h, no modifier and ll, for every flag combination,
 *    several widths and precisions and edge values: the C library is the
 *    reference for this unit's own integer formatting.
 * 3. b and B agree with a binary reference built here digit by digit, under
 *    the same flags, widths and precisions.
 * 4. Every function: printf and fprintf to a stream, sprintf, snprintf
 *    truncated at every size, the v forms, and the wide forms (whose output
 *    must equal the narrow output widened). Numbered arguments, '*' widths and
 *    precisions, %n of every type, and conversions the C library formats
 *    mixed into the same format.
 * 5. Errors: invalid formats, mixed numbering and counts past INT_MAX.
 *
 * crosscheck.c compares the b, B, wN and wfN output with glibc.
 * Clang 21 does not know the wN and wfN modifiers yet (llvm-project pull
 * request 199991), so -Wformat is turned off around the lines that use them.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <inttypes.h>
#include <limits.h>
#include <math.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

/* C23's prototypes, unchanged by the replacement. */
static_assert(_Generic(&printf, int (*)(const char *, ...): 1, default: 0));
static_assert(_Generic(&fprintf, int (*)(FILE *, const char *, ...): 1, default: 0));
static_assert(_Generic(&sprintf, int (*)(char *, const char *, ...): 1, default: 0));
static_assert(_Generic(&snprintf, int (*)(char *, size_t, const char *, ...): 1, default: 0));
static_assert(_Generic(&vprintf, int (*)(const char *, va_list): 1, default: 0));
static_assert(_Generic(&vfprintf, int (*)(FILE *, const char *, va_list): 1, default: 0));
static_assert(_Generic(&vsprintf, int (*)(char *, const char *, va_list): 1, default: 0));
static_assert(_Generic(&vsnprintf, int (*)(char *, size_t, const char *, va_list): 1, default: 0));
static_assert(_Generic(&wprintf, int (*)(const wchar_t *, ...): 1, default: 0));
static_assert(_Generic(&fwprintf, int (*)(FILE *, const wchar_t *, ...): 1, default: 0));
static_assert(_Generic(&swprintf, int (*)(wchar_t *, size_t, const wchar_t *, ...): 1, default: 0));
static_assert(_Generic(&vwprintf, int (*)(const wchar_t *, va_list): 1, default: 0));
static_assert(_Generic(&vfwprintf, int (*)(FILE *, const wchar_t *, va_list): 1, default: 0));
static_assert(_Generic(&vswprintf, int (*)(wchar_t *, size_t, const wchar_t *, va_list): 1, default: 0));

/* 7.23.1: an integer constant expression usable in #if, below 64. */
#if !defined(_PRINTF_NAN_LEN_MAX) || _PRINTF_NAN_LEN_MAX >= 64 || _PRINTF_NAN_LEN_MAX < 3
#error "_PRINTF_NAN_LEN_MAX"
#endif

static int failures;
#define EXPECT(condition, ...)              \
  do {                                      \
    if (!(condition)) {                     \
      printf("FAIL line %d: ", __LINE__);   \
      printf(__VA_ARGS__);                  \
      printf("\n");                         \
      failures++;                           \
    }                                       \
  } while (0)

/* Every combination of the five flags, as text. */
static void flag_text(int bits, char *out) {
  static const char flags[] = "-+ #0";
  for (int i = 0; i < 5; i++)
    if (bits & (1 << i)) *out++ = flags[i];
  *out = '\0';
}

/* Builds "%<flags><width><precision><length><conversion>". */
static void make_format(char *out, size_t size, int flag_bits, const char *width,
                        const char *precision, const char *length, char conversion) {
  char flags[8];
  flag_text(flag_bits, flags);
  snprintf(out, size, "%%%s%s%s%s%c", flags, width, precision, length, conversion);
}

static const char *const widths[] = {"", "1", "7", "25"};
static const char *const precisions[] = {"", ".", ".0", ".1", ".5", ".30"};

/* 2: wN, wfN against the C library's own length modifiers. */
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat"
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
static int compare_with_classic(const char *w, const char *classic, long long value) {
  static const char conversions[] = "diouxX";
  int compared = 0;
  for (int f = 0; f < 32; f++) {
    for (size_t wi = 0; wi < sizeof widths / sizeof widths[0]; wi++) {
      for (size_t p = 0; p < sizeof precisions / sizeof precisions[0]; p++) {
        for (int c = 0; c < 6; c++) {
          char a[64], b[64], got[128], want[128];
          make_format(a, sizeof a, f, widths[wi], precisions[p], w, conversions[c]);
          make_format(b, sizeof b, f, widths[wi], precisions[p], classic, conversions[c]);
          int n = strcmp(classic, "ll") == 0 ? snprintf(got, sizeof got, a, value)
                                              : snprintf(got, sizeof got, a, (int)value);
          int m = strcmp(classic, "ll") == 0 ? snprintf(want, sizeof want, b, value)
                                              : snprintf(want, sizeof want, b, (int)value);
          EXPECT(n == m && strcmp(got, want) == 0, "%s gives \"%s\" (%d), %s gives \"%s\" (%d)", a,
                 got, n, b, want, m);
          compared++;
        }
      }
    }
  }
  return compared;
}
#pragma GCC diagnostic pop

/* 3: an independent binary formatter, written from 7.23.6.1 for b and B. */
static void reference_binary(char *out, int flag_bits, int width, int precision, char conversion,
                             unsigned long long value) {
  bool left = flag_bits & 1, alternate = flag_bits & 8, zero = flag_bits & 16;
  char digits[80];
  int n = 0;
  for (unsigned long long v = value; v != 0; v >>= 1) digits[n++] = (char)('0' + (v & 1));
  int minimum = precision < 0 ? 1 : precision; /* default precision 1 */
  int zeros = minimum > n ? minimum - n : 0;
  const char *prefix = alternate && value != 0 ? (conversion == 'b' ? "0b" : "0B") : "";
  int body = (int)strlen(prefix) + zeros + n;
  int pad = width > body ? width - body : 0;
  bool zero_pad = zero && !left && precision < 0;
  char *o = out;
  if (!left && !zero_pad)
    for (int i = 0; i < pad; i++) *o++ = ' ';
  for (const char *s = prefix; *s; s++) *o++ = *s;
  if (zero_pad)
    for (int i = 0; i < pad; i++) *o++ = '0';
  for (int i = 0; i < zeros; i++) *o++ = '0';
  while (n > 0) *o++ = digits[--n];
  if (left)
    for (int i = 0; i < pad; i++) *o++ = ' ';
  *o = '\0';
}

#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
static int compare_with_reference(unsigned long long value) {
  static const int width_values[] = {-1, 1, 7, 25, 70};
  static const int precision_values[] = {-1, 0, 1, 5, 30, 70};
  int compared = 0;
  for (int f = 0; f < 32; f++) {
    for (size_t wi = 0; wi < sizeof width_values / sizeof width_values[0]; wi++) {
      for (size_t p = 0; p < sizeof precision_values / sizeof precision_values[0]; p++) {
        for (int c = 0; c < 2; c++) {
          char conversion = c == 0 ? 'b' : 'B';
          char width[8] = "", precision[8] = "", format[64], got[256], want[256];
          if (width_values[wi] >= 0) snprintf(width, sizeof width, "%d", width_values[wi]);
          if (precision_values[p] >= 0) snprintf(precision, sizeof precision, ".%d", precision_values[p]);
          make_format(format, sizeof format, f, width, precision, "ll", conversion);
          int n = snprintf(got, sizeof got, format, value);
          reference_binary(want, f, width_values[wi], precision_values[p], conversion, value);
          EXPECT(n == (int)strlen(want) && strcmp(got, want) == 0, "%s of %llu: \"%s\", expected \"%s\"",
                 format, value, got, want);
          compared++;
        }
      }
    }
  }
  return compared;
}
#pragma GCC diagnostic pop

/* 4: the v forms, through a function of our own. */
static int my_vsnprintf(char *s, size_t n, const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vsnprintf(s, n, format, ap);
  va_end(ap);
  return result;
}
static int my_vsprintf(char *s, const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vsprintf(s, format, ap);
  va_end(ap);
  return result;
}
static int my_vprintf(const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vprintf(format, ap);
  va_end(ap);
  return result;
}
static int my_vfprintf(FILE *f, const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vfprintf(f, format, ap);
  va_end(ap);
  return result;
}
static int my_vswprintf(wchar_t *s, size_t n, const wchar_t *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vswprintf(s, n, format, ap);
  va_end(ap);
  return result;
}
static int my_vwprintf(const wchar_t *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vwprintf(format, ap);
  va_end(ap);
  return result;
}

static void widen(const char *s, wchar_t *out) {
  while ((*out++ = (unsigned char)*s++) != 0) {
  }
}

int main(void) {
  /* 1. Examples. */
  printf("[%b] [%#b] [%B] [%#B] [%08b] [%#010b] [%-8b] [%.6b] [%#.6b]\n", 5u, 5u, 5u, 5u, 5u, 5u,
         5u, 5u, 5u);
  printf("zero: [%b] [%#b] [%.0b] [%#.0b] [%5.0b]\n", 0u, 0u, 0u, 0u, 0u);
  printf("types: [%hhb] [%hb] [%lb] [%llb] [%jb] [%zb] [%tb]\n", 0x1ffu, 0x1ffffu, 6ul,
         ~0ull, (uintmax_t)9, (size_t)10, (ptrdiff_t)11);
  printf("_PRINTF_NAN_LEN_MAX %d: [%f] [%f] [%e] [%G] [%a] longest %d\n", _PRINTF_NAN_LEN_MAX, NAN,
         -NAN, NAN, -NAN, NAN, (int)strlen("-nan"));
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat"
  printf("w: [%w8d] [%w8u] [%w16d] [%w16x] [%w32i] [%w32o] [%w64d] [%w64X] [%w64b]\n", -1, 300,
         70000, -1, INT32_MIN, 8u, (int64_t)INT64_MIN, (uint64_t)UINT64_MAX, (uint64_t)5);
  printf("wf: [%wf8d] [%wf16u] [%wf32x] [%wf64d] [%#wf8B] [%wf16i]\n", (int_fast8_t)-128,
         (uint_fast16_t)65535, (uint_fast32_t)255, (int_fast64_t)INT64_MAX, (uint_fast8_t)2,
         (int_fast16_t)-32768);
  int8_t n8 = 0;
  int16_t n16 = 0;
  int32_t n32 = 0;
  int64_t n64 = 0;
  int_fast8_t f8 = 0;
  int_fast16_t f16 = 0;
  int_fast32_t f32 = 0;
  int_fast64_t f64 = 0;
  printf("%%wNn:%w8n.%w16n..%w32n...%w64n....%wf8n.....%wf16n......%wf32n.......%wf64n|", &n8,
         &n16, &n32, &n64, &f8, &f16, &f32, &f64);
  printf(" %d %d %d %lld %d %d %d %lld\n", n8, n16, n32, (long long)n64, f8, f16, (int)f32,
         (long long)f64);
#pragma GCC diagnostic pop

  /* 2 and 3. */
  int compared = 0;
  static const long long values[] = {0, 1, -1, 7, 127, -128, 255, 32767, -32768, 65535,
                                     INT_MAX, INT_MIN, LLONG_MAX, LLONG_MIN, 0x5A5A5A5A5A5Ell};
  for (size_t i = 0; i < sizeof values / sizeof values[0]; i++) {
    compared += compare_with_classic("w8", "hh", values[i]);
    compared += compare_with_classic("w16", "h", values[i]);
    compared += compare_with_classic("w32", "", values[i]);
    compared += compare_with_classic("w64", "ll", values[i]);
    compared += compare_with_classic("wf8", "hh", values[i]);
    compared += compare_with_classic(sizeof(int_fast16_t) == 2 ? "wf16" : "wf32",
                                     sizeof(int_fast16_t) == 2 ? "h" : "", values[i]);
    compared += compare_with_classic("wf32", "", values[i]);
    compared += compare_with_classic("wf64", "ll", values[i]);
  }
  printf("wN and wfN against hh, h, none and ll: %d formats compared\n", compared);
  compared = 0;
  static const unsigned long long binary[] = {0, 1, 2, 5, 255, 256, 0x80000000u, ULLONG_MAX,
                                              0x8000000000000000ull, 0x5555555555555555ull};
  for (size_t i = 0; i < sizeof binary / sizeof binary[0]; i++) compared += compare_with_reference(binary[i]);
  printf("b and B against a reference: %d formats compared\n", compared);

  /* 4. Every function. */
  char full[128], part[128], wide_as_narrow[128];
  int length = snprintf(full, sizeof full, "%1$s%2$d=%3$#b, %4$5.3s|%5$-4d|%%|%6$+.2f|%7$c|%8$#x|%1$s", "x",
                        0, 10u, "abcdef", 42, 2.5, 'z', 255u);
  printf("numbered: %d \"%s\"\n", length, full);
  length = snprintf(full, sizeof full, "%*b|%-*b|%.*b|%*.*b|%*b", 6, 5u, 6, 5u, 4, 5u, 8, 6, 5u, -6, 5u);
  printf("stars: %d \"%s\"\n", length, full);
  length = snprintf(full, sizeof full, "%3$*1$.*2$b|%1$d", 9, 5, 3u);
  printf("numbered stars: %d \"%s\"\n", length, full);
  int counts[4];
  signed char nc;
  short ns;
  long nl;
  long long nll;
  intmax_t nj;
  ptrdiff_t nt;
  length = snprintf(full, sizeof full, "%b%n%s%hhn%b%hn%ln%lln%jn%zn%tn|%b", 1u, &counts[0], "abc", &nc, 6u,
                    &ns, &nl, &nll, &nj, &nt, &nt, 0u);
  printf("%%n: %d %d %d %d %ld %lld %jd %td \"%s\"\n", length, counts[0], nc, ns, nl, nll, nj, nt, full);
  for (size_t size = 0; size <= 12; size++) {
    memset(part, '#', sizeof part);
    int n = snprintf(size == 0 ? nullptr : part, size, "%#b|%s|%b", 5u, "xyz", 6u);
    int m = my_vsnprintf(size == 0 ? nullptr : part + 64, size, "%#b|%s|%b", 5u, "xyz", 6u);
    EXPECT(n == 13 && m == 13, "snprintf size %zu returns %d and %d", size, n, m);
    if (size > 0) {
      EXPECT(strlen(part) == size - 1 && strncmp(part, "0b101|xyz|110", size - 1) == 0,
             "snprintf size %zu wrote \"%s\"", size, part);
      EXPECT(strcmp(part, part + 64) == 0, "vsnprintf size %zu wrote \"%s\"", size, part + 64);
      EXPECT(part[size] == '#', "snprintf size %zu wrote past the end", size);
    }
  }
  printf("snprintf and vsnprintf: truncated correctly at every size from 0 to 12\n");
  length = sprintf(full, "%B|%ls", 9u, L"wide");
  int vlength = my_vsprintf(part, "%B|%ls", 9u, L"wide");
  printf("sprintf: %d \"%s\", vsprintf: %d \"%s\"\n", length, full, vlength, part);
  length = printf("printf: [%#b]", 3u);
  printf(" returned %d\n", length);
  length = my_vprintf("vprintf: [%#B]", 3u);
  printf(" returned %d\n", length);
  length = fprintf(stdout, "fprintf: [%-5b]", 3u);
  printf(" returned %d\n", length);
  length = my_vfprintf(stdout, "vfprintf: [%5b]", 3u);
  printf(" returned %d\n", length);
  fflush(stdout);

  /* Wide: the same formats give the same output, widened. */
  static const char *const formats[] = {
      "%b", "%#B", "%#010b|%s", "%-6b|%5.2f", "%3$s %2$b %1$d", "%.0b%c", "%*b|%%|%ls",
  };
  for (size_t i = 0; i < sizeof formats / sizeof formats[0]; i++) {
    wchar_t wformat[64], wout[128];
    widen(formats[i], wformat);
    int n, m;
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
#pragma GCC diagnostic ignored "-Wformat-extra-args"
#pragma GCC diagnostic ignored "-Wformat"
    switch (i) {
    case 2: n = snprintf(full, sizeof full, formats[i], 37u, "str"), m = swprintf(wout, 128, wformat, 37u, "str"); break;
    case 3: n = snprintf(full, sizeof full, formats[i], 37u, 3.14159), m = my_vswprintf(wout, 128, wformat, 37u, 3.14159); break;
    case 4: n = snprintf(full, sizeof full, formats[i], -7, 37u, "third"), m = swprintf(wout, 128, wformat, -7, 37u, "third"); break;
    case 5: n = snprintf(full, sizeof full, formats[i], 0u, 'q'), m = swprintf(wout, 128, wformat, 0u, L'q'); break;
    case 6: n = snprintf(full, sizeof full, formats[i], 9, 37u, L"wide"), m = swprintf(wout, 128, wformat, 9, 37u, L"wide"); break;
    default: n = snprintf(full, sizeof full, formats[i], 37u), m = swprintf(wout, 128, wformat, 37u); break;
    }
#pragma GCC diagnostic pop
    size_t k = 0;
    for (; wout[k] != L'\0'; k++) wide_as_narrow[k] = (char)wout[k];
    wide_as_narrow[k] = '\0';
    printf("wide \"%s\": %d \"%s\"%s\n", formats[i], m, wide_as_narrow,
           n == m && strcmp(full, wide_as_narrow) == 0 ? "" : " DIFFERS FROM NARROW");
  }
  wchar_t small[6];
  errno = 0;
  printf("swprintf too small: %d, ", swprintf(small, 6, L"%b", 255u));
  printf("exactly full: %d, ", swprintf(small, 6, L"%b", 31u));
  printf("size 0: %d\n", swprintf(small, 0, L"%b", 1u));
  /* At every size around the length, as the C library's swprintf does for the
   * same text: -1 unless the output and its null fit. */
  for (size_t size = 1; size <= 9; size++) {
    wchar_t mine[9], theirs[9];
    wmemset(mine, L'?', 9);
    wmemset(theirs, L'?', 9);
    int a = swprintf(mine, size, L"%b", 63u);
    int b = swprintf(theirs, size, L"%ls", L"111111");
    EXPECT(a == b && (a < 0 || wmemcmp(mine, theirs, 9) == 0), "swprintf size %zu: %d, C library %d", size,
           a, b);
    printf("%s %d", size == 1 ? "swprintf of 6 characters, sizes 1 to 9:" : "", a);
  }
  printf("\n");
  /* 5. Errors, in formats that use a C23 conversion: nothing is written. */
  static const char *const invalid[] = {"ab%b%", "ab%b%y", "%b%k", "%Lb", "%hhf%b", "%1$b %d", "%b %2$d", "%1$b %3$d", "%*1$b"};
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
#pragma GCC diagnostic ignored "-Wformat"
  for (size_t i = 0; i < sizeof invalid / sizeof invalid[0]; i++) {
    strcpy(full, "unchanged");
    errno = 0;
    int n = snprintf(full, sizeof full, invalid[i], 1u, 2, 3);
    printf("invalid \"%s\": %d, errno EINVAL %d, \"%s\"\n", invalid[i], n, errno == EINVAL, full);
  }
  static const char *const sizes[] = {"%w0d", "%w08d", "%w7d", "%w128d", "%wf24d", "%w32f", "%w32s", "%w32", "%wd"};
  for (size_t i = 0; i < sizeof sizes / sizeof sizes[0]; i++) {
    errno = 0;
    int n = snprintf(full, sizeof full, sizes[i], 1);
    printf("invalid \"%s\": %d, errno EINVAL %d\n", sizes[i], n, errno == EINVAL);
  }
  errno = 0;
  int n = snprintf(nullptr, 0, "%2147483647b%2147483647b", 1u, 1u);
  printf("past INT_MAX: %d, errno EOVERFLOW %d\n", n, errno == EOVERFLOW);
  errno = 0;
  n = snprintf(nullptr, 0, "%2147483648b", 1u);
  printf("width past INT_MAX: %d, errno EOVERFLOW %d\n", n, errno == EOVERFLOW);
  errno = 0;
  n = snprintf(nullptr, 0, "%*b", INT_MIN, 1u);
  printf("width INT_MIN: %d, errno EOVERFLOW %d\n", n, errno == EOVERFLOW);
#pragma GCC diagnostic pop
  /* Last, since a stream that has had wide output must not get byte output. */
  fflush(stdout);
  length = wprintf(L"wprintf: [%#b] [%ls]", 6u, L"wide");
  wprintf(L" returned %d\n", length);
  length = my_vwprintf(L"vwprintf: [%B]", 6u);
  wprintf(L" returned %d\n", length);
  length = fwprintf(stdout, L"fwprintf: [%5.3b]", 1u);
  wprintf(L" returned %d\n", length);

  wprintf(L"%d failures\n", failures);
  return 0;
}
