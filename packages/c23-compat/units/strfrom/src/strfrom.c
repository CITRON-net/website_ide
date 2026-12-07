/* SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>

/* C23 allows exactly "%", an optional precision (a period and optional
 * digits) and one of a A e E f F g G. Returns the conversion character, with
 * the precision (or -1) in *precision, or 0 for any other format. */
static char parse_format(const char *format, int *precision) {
  if (*format++ != '%') return 0;
  *precision = -1;
  if (*format == '.') {
    format++;
    long digits = 0;
    while (*format >= '0' && *format <= '9') {
      digits = digits * 10 + (*format++ - '0');
      if (digits > INT_MAX) return 0;
    }
    *precision = (int)digits;
  }
  char conversion = *format++;
  switch (conversion) {
    case 'a': case 'A': case 'e': case 'E': case 'f': case 'F': case 'g': case 'G':
      return *format == '\0' ? conversion : 0;
    default:
      return 0;
  }
}

/* Any other format is undefined behaviour in C23. These functions report it:
 * they store an empty string when there is room, set errno to EINVAL and
 * return -1. */
static int invalid(char *s, size_t n) {
  if (n > 0) s[0] = '\0';
  errno = EINVAL;
  return -1;
}

int strfromd(char *restrict s, size_t n, const char *restrict format, double fp) {
  int precision;
  char conversion = parse_format(format, &precision);
  if (conversion == 0) return invalid(s, n);
  const char pattern[] = {'%', '.', '*', conversion, '\0'};
  return snprintf(s, n, pattern, precision, fp);
}

int strfromf(char *restrict s, size_t n, const char *restrict format, float fp) {
  return strfromd(s, n, format, (double)fp);
}

/* Formats a long double like printf("%Lf"): the program must be linked with
 * -lc-printscan-long-double, or the C library stops it with a message. */
int strfroml(char *restrict s, size_t n, const char *restrict format, long double fp) {
  int precision;
  char conversion = parse_format(format, &precision);
  if (conversion == 0) return invalid(s, n);
  const char pattern[] = {'%', '.', '*', 'L', conversion, '\0'};
  return snprintf(s, n, pattern, precision, fp);
}
