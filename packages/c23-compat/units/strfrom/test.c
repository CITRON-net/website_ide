/* Test for unit "strfrom" (C23 7.24.1): the prototypes, examples, and the
 * definition itself: strfromd(s, n, format, fp) is snprintf(s, n, format, fp)
 * with the conversion applied to the function's type. Checked for every
 * allowed format shape and buffer size on many values. Formats C23 leaves
 * undefined are reported as errors (a Klisson choice). crosscheck.c compares
 * the results with glibc. Linked with -lc-printscan-long-double for strfroml.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <float.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static_assert(_Generic(&strfromd, int (*)(char *, size_t, const char *, double): 1, default: 0),
              "int strfromd(char * restrict s, size_t n, const char * restrict format, double fp)");
static_assert(_Generic(&strfromf, int (*)(char *, size_t, const char *, float): 1, default: 0),
              "int strfromf(char * restrict s, size_t n, const char * restrict format, float fp)");
static_assert(_Generic(&strfroml, int (*)(char *, size_t, const char *, long double): 1, default: 0),
              "int strfroml(char * restrict s, size_t n, const char * restrict format, long double fp)");

/* Compares one call with snprintf and the same conversion for the type
 * (L for long double), output buffer and return value included. */
static int differences;
#define SAME_AS_SNPRINTF(function, length_modifier, value)                                          \
  do {                                                                                              \
    static const char conversions[] = "aAeEfFgG";                                                   \
    static const char *const precisions[] = {"", ".", ".0", ".1", ".6", ".17", ".40"};              \
    static const size_t sizes[] = {0, 1, 3, 8, 64, 512};                                            \
    for (size_t c = 0; c < sizeof conversions - 1; c++) {                                           \
      for (size_t p = 0; p < sizeof precisions / sizeof precisions[0]; p++) {                       \
        char format[8], reference[8];                                                               \
        snprintf(format, sizeof format, "%%%s%c", precisions[p], conversions[c]);                   \
        snprintf(reference, sizeof reference, "%%%s" length_modifier "%c", precisions[p], conversions[c]); \
        for (size_t s = 0; s < sizeof sizes / sizeof sizes[0]; s++) {                              \
          char got[512], want[512];                                                                 \
          memset(got, 'X', sizeof got);                                                             \
          memset(want, 'X', sizeof want);                                                           \
          int a = function(sizes[s] == 0 ? nullptr : got, sizes[s], format, value);                 \
          int b = snprintf(sizes[s] == 0 ? nullptr : want, sizes[s], reference, value);             \
          if (a != b || memcmp(got, want, sizeof got) != 0) differences++;                          \
        }                                                                                           \
      }                                                                                             \
    }                                                                                               \
  } while (0)

static void show(const char *format, double value) {
  char text[64];
  int length = strfromd(text, sizeof text, format, value);
  printf("strfromd(\"%s\", %g) = \"%s\" (%d)\n", format, value, text, length);
}

int main(void) {
  show("%.2f", 1.5);
  show("%g", 1e20);
  show("%.3e", 12345.678);
  show("%a", 1.0);
  show("%A", 0.5);
  show("%.0f", 2.5);
  show("%F", INFINITY);
  show("%G", 0.0001);
  show("%.f", 7.25);

  char small[4];
  int needed = strfromd(small, sizeof small, "%f", 3.14159);
  printf("truncated to \"%s\", needs %d characters\n", small, needed);
  printf("size only: %d\n", strfromd(nullptr, 0, "%.1f", 99.5));

  char text[64];
  printf("strfromf(\"%%.9g\", 0.1f) = \"%s\"\n", (strfromf(text, sizeof text, "%.9g", 0.1f), text));
  printf("strfroml(\"%%.25f\", 0.1L) = \"%s\"\n", (strfroml(text, sizeof text, "%.25f", 0.1L), text));
  printf("strfromd(\"%%.25f\", 0.1)  = \"%s\"\n", (strfromd(text, sizeof text, "%.25f", 0.1), text));

  const double doubles[] = {0.0, -0.0, 1.0, -2.5, 0.1, 1e300, DBL_MIN, DBL_TRUE_MIN, DBL_MAX, INFINITY, NAN};
  for (size_t i = 0; i < sizeof doubles / sizeof doubles[0]; i++) {
    SAME_AS_SNPRINTF(strfromd, "", doubles[i]);
    SAME_AS_SNPRINTF(strfromf, "", (float)doubles[i]);
    SAME_AS_SNPRINTF(strfroml, "L", (long double)doubles[i]);
  }
  SAME_AS_SNPRINTF(strfroml, "L", LDBL_MAX);
  SAME_AS_SNPRINTF(strfroml, "L", LDBL_TRUE_MIN);
  SAME_AS_SNPRINTF(strfroml, "L", 0.1L);
  printf("same as snprintf for 8 conversions x 7 precisions x 6 sizes x 36 values: %d differences\n",
         differences);

  const char *invalid[] = {"%d", "%5.2f", "x%f", "%f ", "%", "%.*f", "%Lf", "%-f", ""};
  for (size_t i = 0; i < sizeof invalid / sizeof invalid[0]; i++) {
    errno = 0;
    text[0] = 'X';
    int result = strfromd(text, sizeof text, invalid[i], 1.0);
    printf("invalid \"%s\": %d, errno EINVAL %d, empty %d\n", invalid[i], result, errno == EINVAL, text[0] == '\0');
  }
  return 0;
}
