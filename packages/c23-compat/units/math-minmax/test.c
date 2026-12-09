/* Test for unit "math-minmax" (C23 7.12.12.4 to 7.12.12.11, F.10.9.4 and
 * F.10.9.5).
 *
 * 1. Exact prototypes of the 24 functions.
 * 2. Every pair of -inf, -2, -1.5, -0, +0, 1.5, 2, +inf, a quiet NaN and a
 *    signaling NaN, for every function and type, against a reference built
 *    from each value's position in the order (or the order of magnitudes),
 *    which is independent of the code under test.
 * 3. Random pairs agree with fmax, fmin and fabs where those are exact
 *    references: not equal values of opposite sign.
 * SPDX-License-Identifier: MIT-0 */
#include <math.h>
#include <stdint.h>
#include <stdio.h>

#define TYPES(name)                                                                             \
  static_assert(_Generic(&name, double (*)(double, double): 1, default: 0));                   \
  static_assert(_Generic(&name##f, float (*)(float, float): 1, default: 0));                   \
  static_assert(_Generic(&name##l, long double (*)(long double, long double): 1, default: 0))
TYPES(fmaximum);
TYPES(fminimum);
TYPES(fmaximum_mag);
TYPES(fminimum_mag);
TYPES(fmaximum_num);
TYPES(fminimum_num);
TYPES(fmaximum_mag_num);
TYPES(fminimum_mag_num);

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

/* The values in increasing order; then two NaNs. Their magnitude order: */
#define COUNT 10
#define NUMBERS 8
static const char *const names[COUNT] = {"-inf", "-2", "-1.5", "-0", "+0", "1.5", "2", "+inf", "qnan", "snan"};
static const int magnitude[NUMBERS] = {3, 2, 1, 0, 0, 1, 2, 3}; /* ties broken by order */

/* The expected result for values i and j: an index, or -1 for a NaN. */
static int expected(int function, int i, int j) {
  bool nan_i = i >= NUMBERS, nan_j = j >= NUMBERS;
  bool num = function >= 4; /* the _num forms */
  if (nan_i || nan_j) {
    if (num && !(nan_i && nan_j)) return nan_i ? j : i;
    return -1;
  }
  bool maximum = function % 2 == 0, mag = function == 2 || function == 3 || function >= 6;
  if (mag && magnitude[i] != magnitude[j])
    return (magnitude[i] > magnitude[j]) == maximum ? i : j;
  return (i > j) == maximum ? i : j;
}

static const char *const function_names[8] = {"fmaximum", "fminimum", "fmaximum_mag", "fminimum_mag",
                                              "fmaximum_num", "fminimum_num", "fmaximum_mag_num",
                                              "fminimum_mag_num"};

/* Same bits for numbers; any quiet NaN for a NaN (a signaling NaN must have
 * been quieted). */
#define MATCHES(T, got, index, values)                                                         \
  ((index) < 0 ? isnan(got) && !__builtin_issignaling(got)                                     \
               : (got) == (values)[index] && signbit(got) == signbit((values)[index]))

#define PAIRS(T, S, SNAN)                                                                       \
  do {                                                                                          \
    T values[COUNT] = {-(T)INFINITY, -2, -1.5, -(T)0.0, 0, 1.5, 2, (T)INFINITY, (T)NAN, SNAN};  \
    EXPECT(__builtin_issignaling(values[9]), #T " signaling NaN");                              \
    T (*const functions[8])(T, T) = {fmaximum##S,     fminimum##S,     fmaximum_mag##S,         \
                                     fminimum_mag##S, fmaximum_num##S, fminimum_num##S,         \
                                     fmaximum_mag_num##S, fminimum_mag_num##S};                 \
    int checked = 0;                                                                            \
    for (int f = 0; f < 8; f++)                                                                 \
      for (int i = 0; i < COUNT; i++)                                                           \
        for (int j = 0; j < COUNT; j++) {                                                       \
          T got = functions[f](values[i], values[j]);                                           \
          int e = expected(f, i, j);                                                            \
          EXPECT(MATCHES(T, got, e, values), #T " %s(%s, %s): expected %s", function_names[f],  \
                 names[i], names[j], e < 0 ? "nan" : names[e]);                                \
          checked++;                                                                            \
        }                                                                                       \
    printf(#T ": %d pairs correct\n", checked);                                                 \
  } while (0)

static uint64_t state = 0x9E3779B97F4A7C15u;
static uint64_t next_random(void) {
  state ^= state << 13;
  state ^= state >> 7;
  state ^= state << 17;
  return state;
}

int main(void) {
  /* The cases that set these functions apart from fmax and fmin. */
  printf("fmax(-0, +0) is the C library's choice; fmaximum(-0, +0) = %g, fminimum(+0, -0) = %g\n",
         fmaximum(-0.0, 0.0), fminimum(0.0, -0.0));
  printf("fmaximum(1, NAN) = %g, fmaximum_num(1, NAN) = %g, fminimum_num(NAN, -1) = %g\n",
         fabs(fmaximum(1, NAN)), fmaximum_num(1, NAN), fminimum_num(NAN, -1));
  printf("fmaximum_mag(-3, 2) = %g, fminimum_mag(-3, 2) = %g, fmaximum_mag(-2, 2) = %g, "
         "fminimum_mag(-2, 2) = %g\n",
         fmaximum_mag(-3, 2), fminimum_mag(-3, 2), fmaximum_mag(-2, 2), fminimum_mag(-2, 2));
  printf("signaling NaN: fmaximum_num(snan, 4) = %g, fmaximum(snan, 4) is %s\n",
         fmaximum_num(__builtin_nans(""), 4),
         __builtin_issignaling(fmaximum(__builtin_nans(""), 4)) ? "signaling" : "quiet");

  /* Direct calls of the long double _num forms: Clang 21 crashes on them
   * unless the header keeps it from treating them as builtins. */
  long double a = 1.5L, b = -2.5L;
  printf("long double direct calls: %Lg %Lg %Lg %Lg\n", fmaximum_numl(a, b), fminimum_numl(a, b),
         fmaximum_numl(a, (long double)NAN), fminimum_numl((long double)NAN, b));

  PAIRS(float, f, __builtin_nansf(""));
  PAIRS(double, , __builtin_nans(""));
  PAIRS(long double, l, __builtin_nansl(""));

  /* 3. Random pairs of the same and different magnitudes. */
  int checked = 0;
  for (int n = 0; n < 200000; n++) {
    uint64_t r = next_random(), s = next_random();
    double x = ldexp((double)(r >> 11), (int)(r % 200) - 150);
    double y = s & 1 ? -x : ldexp((double)(s >> 11), (int)(s % 200) - 150);
    if (r & 0x100) x = -x;
    if (x == y && signbit(x) != signbit(y)) continue;
    EXPECT(fmaximum(x, y) == fmax(x, y) && fminimum(x, y) == fmin(x, y), "%a %a", x, y);
    EXPECT(fmaximumf((float)x, (float)y) == fmaxf((float)x, (float)y), "f %a %a", x, y);
    EXPECT(fminimuml(x, y) == fminl(x, y), "l %a %a", x, y);
    double mag = fabs(x) > fabs(y) ? x : fabs(y) > fabs(x) ? y : fmax(x, y);
    EXPECT(fmaximum_mag(x, y) == mag && fmaximum_mag_num(x, y) == mag, "mag %a %a", x, y);
    checked += 5;
  }
  printf("random: %d results agree with fmax, fmin and fabs\n", checked);
  printf("%d failures\n", failures);
  return failures != 0;
}
