/* Formats without a C23 conversion print exactly as before: this program must
 * print the same with and without the overlay, which `pnpm check` verifies.
 * It covers every function, numbered arguments, '*', %n, truncation, wide
 * output, and invalid formats, whose partial output and errno must not change,
 * including "%Lb" and "%k%b", where the invalid part comes before or with b.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <inttypes.h>
#include <limits.h>
#include <math.h>
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

#pragma GCC diagnostic ignored "-Wformat"
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
#pragma GCC diagnostic ignored "-Wformat-extra-args"

static int through_v(char *s, size_t n, const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vsnprintf(s, n, format, ap);
  va_end(ap);
  return result;
}

int main(void) {
  char out[256];
  static const char *const formats[] = {
      "%d %i %u %o %x %X %c %s %%", "%-8d|%08.3f|%+e|% g|%#x|%#o|%.0f", "%hhd %hd %ld %lld %jd %zd %td",
      "%5.2s|%-5c|%10.4e|%a|%A|%G",  "%3$s %1$d %2$c",                 "%*d|%-*d|%.*f|%*.*s",
      "%p",                          "%lc|%ls",                         "%y", "ab%", "%1$d %d", "%Lb", "%k%b",
  };
  for (size_t i = 0; i < sizeof formats / sizeof formats[0]; i++) {
    errno = 0;
    strcpy(out, "untouched");
    int n;
    switch (i) {
    case 0: n = snprintf(out, sizeof out, formats[i], -42, 7, 3000000000u, 8u, 255u, 255u, 'Q', "text"); break;
    case 1: n = snprintf(out, sizeof out, formats[i], 42, 3.14159, 12345.678, 0.0001, 255u, 8u, 2.5); break;
    case 2: n = snprintf(out, sizeof out, formats[i], 300, 70000, -5L, LLONG_MIN, INTMAX_MAX, (size_t)9, (ptrdiff_t)-9); break;
    case 3: n = snprintf(out, sizeof out, formats[i], "abcdef", 'x', -1.5e-300, 1.0, -0.5, 1e100); break;
    case 4: n = snprintf(out, sizeof out, formats[i], 5, 'k', "third"); break;
    case 5: n = snprintf(out, sizeof out, formats[i], 6, 1, -6, 2, 3, 2.71828, 7, 2, "string"); break;
    case 6: n = snprintf(out, sizeof out, formats[i], (void *)0x1234); break;
    case 7: n = snprintf(out, sizeof out, formats[i], (wint_t)L'w', L"wide"); break;
    default: n = snprintf(out, sizeof out, formats[i], 1, 2, 3); break;
    }
    printf("\"%s\": %d errno %d \"%s\"\n", formats[i], n, errno, out);
  }
  int a = 0, b = 0;
  signed char c = 0;
  long long d = 0;
  printf("%s%n%d%hhn|%lln%n\n", "count", &a, 12345, &c, &d, &b);
  printf("%%n: %d %d %lld %d\n", a, c, d, b);
  for (size_t size = 0; size < 8; size++) {
    memset(out, '#', 16);
    int n = through_v(size == 0 ? nullptr : out, size, "%s-%d", "abc", 1234);
    out[15] = '\0';
    printf("size %zu: %d \"%s\"\n", size, n, out);
  }
  printf("NaN and infinity: %f %F %e %g %a\n", NAN, -INFINITY, -NAN, INFINITY, NAN);
  fprintf(stdout, "%s %d\n", "fprintf", sprintf(out, "%x", 48879u));
  wchar_t wide[64];
  int n = swprintf(wide, 64, L"%d %ls %s %c %5.1f", -3, L"wide", "narrow", 'c', 9.25);
  printf("swprintf %d \"%ls\"\n", n, wide);
  n = swprintf(wide, 4, L"%d", 12345);
  printf("swprintf too small %d\n", n);
  fflush(stdout);
  wprintf(L"wprintf %d %ls %s\n", 7, L"wide", "narrow");
  return 0;
}
