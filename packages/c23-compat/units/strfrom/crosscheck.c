/* Cross-check for unit "strfrom": strfromd, strfromf and strfroml give the
 * same strings and return values as another C library's, for every allowed
 * conversion with and without a precision, special values, and buffer sizes
 * from 0 (with a null pointer) to large enough.
 *
 * The hexadecimal (%a, %A) forms are compared for double and float only: for
 * long double they depend on the type's representation, which differs between
 * the two targets. They are also skipped for subnormal values, where C23
 * leaves the digit before the point unspecified (7.23.6.1: glibc prints
 * 0x0.0000000000001p-1022, musl 0x1p-1074). Values given to strfroml are
 * exactly representable in both long double formats.
 * SPDX-License-Identifier: MIT-0 */
#include <float.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const char *const formats[] = {
    "%a", "%A", "%e", "%E", "%f", "%F", "%g", "%G", "%.e", "%.0f", "%.f", "%.1e", "%.3g",
    "%.3a", "%.0a", "%.10e", "%.17g", "%.25e", "%.40f", "%.0g", "%.1G", "%.13A",
};
static const size_t sizes[] = {0, 1, 2, 5, 12, 400};

static uint64_t state = 0x13198A2E03707344u;
static uint64_t next_random(void) { /* splitmix64 */
  uint64_t z = (state += 0x9E3779B97F4A7C15u);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9u;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBu;
  return z ^ (z >> 31);
}

static uint64_t hash = 0xCBF29CE484222325u;
static void add(const char *text) {
  for (; *text != '\0'; text++) hash = (hash ^ (unsigned char)*text) * 0x100000001B3u;
  hash = (hash ^ 0xFF) * 0x100000001B3u;
}

static const bool hexadecimal[sizeof formats / sizeof formats[0]] = {
    [0] = true, [1] = true, [13] = true, [14] = true, [21] = true,
};

/* Calls one function for every format and buffer size. With `print`, shows
 * each result; otherwise adds it to the hash. */
#define RUN(function, value, print, skip_hex)                                 \
  for (size_t f = 0; f < sizeof formats / sizeof formats[0]; f++) {           \
    if (((skip_hex) || fpclassify(value) == FP_SUBNORMAL) && hexadecimal[f]) continue; \
    for (size_t s = 0; s < sizeof sizes / sizeof sizes[0]; s++) {             \
      char buffer[400];                                                       \
      memset(buffer, '#', sizeof buffer);                                     \
      int length = function(sizes[s] == 0 ? nullptr : buffer, sizes[s], formats[f], value); \
      char line[480];                                                         \
      snprintf(line, sizeof line, "%s %s n=%zu -> %d \"%s\"", #function, formats[f], sizes[s], length, \
               sizes[s] == 0 ? "" : buffer);                                  \
      if (print && s == sizeof sizes / sizeof sizes[0] - 1) puts(line);       \
      add(line);                                                              \
    }                                                                         \
  }

int main(void) {
  const double doubles[] = {0.0, -0.0, 1.0, -1.5, 0.1, 1.0 / 3, 2.5, 3.5, 1e300, -1e-300, 123456.789,
                            DBL_MIN, DBL_MAX, DBL_TRUE_MIN, 0x1p53, 0x1p-1022 * 0.75, INFINITY,
                            -INFINITY, NAN};
  for (size_t i = 0; i < sizeof doubles / sizeof doubles[0]; i++) RUN(strfromd, doubles[i], true, false);
  const float floats[] = {0.0f, -0.0f, 1.0f, 0.1f, 1.0f / 3, 3.4028235e38f, FLT_MIN, FLT_TRUE_MIN,
                          16777216.0f, INFINITY, -NAN};
  for (size_t i = 0; i < sizeof floats / sizeof floats[0]; i++) RUN(strfromf, floats[i], true, false);
  const long double longs[] = {0.0L, -0.0L, 1.0L, 0.5L, 0.1, 1.0 / 3, 1e300, DBL_MIN, 0x1p-1074,
                               123456.789, INFINITY, -INFINITY};
  for (size_t i = 0; i < sizeof longs / sizeof longs[0]; i++) RUN(strfroml, longs[i], true, true);
  printf("fixed cases: %016llx\n", (unsigned long long)hash);

  /* Pseudo-random bit patterns: every finite and special double and float. */
  hash = 0xCBF29CE484222325u;
  for (int i = 0; i < 3000; i++) {
    uint64_t bits = next_random();
    double d;
    memcpy(&d, &bits, sizeof d);
    RUN(strfromd, d, false, false);
    uint32_t bits32 = (uint32_t)(bits >> 32);
    float x;
    memcpy(&x, &bits32, sizeof x);
    RUN(strfromf, x, false, false);
    if (isfinite(d)) RUN(strfroml, (long double)d, false, true);
  }
  printf("random cases: %016llx\n", (unsigned long long)hash);
  return 0;
}
