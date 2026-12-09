/* Test for unit "math-rounding" (C23 7.12 and 7.12.9.8 to 7.12.9.11).
 *
 * 1. Exact prototypes, and FP_INT_* distinct and usable in #if.
 * 2. roundeven: a table of ties, signs, zeros, infinities, NaN and the
 *    largest non-integers of each type; then agreement with rint, which
 *    rounds to nearest even on this target (WebAssembly has no other
 *    rounding mode), on 300 000 bit patterns per type.
 * 3. fromfp and ufromfp: every direction on a table of values, agreement
 *    with ceil, floor, trunc, round and roundeven on the bit patterns, and
 *    every range boundary of every width from 1 to the type's precision
 *    plus 2, then widths 0, 200 and UINT_MAX.
 * 4. fromfpx and ufromfpx return the same values (this target has no
 *    floating-point exceptions, so "inexact" cannot be observed).
 * SPDX-License-Identifier: MIT-0 */
#include <float.h>
#include <limits.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static_assert(_Generic(&roundeven, double (*)(double): 1, default: 0));
static_assert(_Generic(&roundevenf, float (*)(float): 1, default: 0));
static_assert(_Generic(&roundevenl, long double (*)(long double): 1, default: 0));
#define FROM_TYPES(name)                                                                        \
  static_assert(_Generic(&name, double (*)(double, int, unsigned int): 1, default: 0));        \
  static_assert(_Generic(&name##f, float (*)(float, int, unsigned int): 1, default: 0));       \
  static_assert(_Generic(&name##l, long double (*)(long double, int, unsigned int): 1, default: 0))
FROM_TYPES(fromfp);
FROM_TYPES(ufromfp);
FROM_TYPES(fromfpx);
FROM_TYPES(ufromfpx);

#if FP_INT_UPWARD == FP_INT_DOWNWARD || FP_INT_UPWARD == FP_INT_TOWARDZERO ||                  \
    FP_INT_UPWARD == FP_INT_TONEARESTFROMZERO || FP_INT_UPWARD == FP_INT_TONEAREST ||          \
    FP_INT_DOWNWARD == FP_INT_TOWARDZERO || FP_INT_DOWNWARD == FP_INT_TONEARESTFROMZERO ||     \
    FP_INT_DOWNWARD == FP_INT_TONEAREST || FP_INT_TOWARDZERO == FP_INT_TONEARESTFROMZERO ||    \
    FP_INT_TOWARDZERO == FP_INT_TONEAREST || FP_INT_TONEARESTFROMZERO == FP_INT_TONEAREST
#error "FP_INT_* macros must be distinct"
#endif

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

static const int directions[] = {FP_INT_UPWARD, FP_INT_DOWNWARD, FP_INT_TOWARDZERO,
                                 FP_INT_TONEARESTFROMZERO, FP_INT_TONEAREST};
static const char *const direction_names[] = {"up", "down", "zero", "away", "even"};

/* Same value, including the sign of zero; any NaN equals any NaN. */
static bool same(long double a, long double b) {
  return (isnan(a) && isnan(b)) || (a == b && signbit(a) == signbit(b));
}

/* Prints a result: NaN without its sign (C leaves it unspecified), large
 * values in hexadecimal so that every digit shows. */
static void show(long double v) {
  if (isnan(v)) printf(" nan");
  else if (isfinite(v) && fabsl(v) >= 0x1p20L) printf(" %La", v); /* exactly */
  else printf(" %Lg", v);
}

static uint64_t state = 0x9E3779B97F4A7C15u;
static uint64_t next_random(void) {
  state ^= state << 13;
  state ^= state >> 7;
  state ^= state << 17;
  return state;
}

/* The reference rounding of each direction, through other functions. */
#define REFERENCE(T, S)                                                                         \
  static T reference_##T##S(T x, int d) {                                                       \
    switch (d) {                                                                                \
    case 0: return ceil##S(x);                                                                  \
    case 1: return floor##S(x);                                                                 \
    case 2: return trunc##S(x);                                                                 \
    case 3: return round##S(x);                                                                 \
    default: return rint##S(x);                                                                 \
    }                                                                                           \
  }
typedef long double long_double;
REFERENCE(float, f)
REFERENCE(double, )
REFERENCE(long_double, l)

/* 2 and 3 on random bit patterns: values near integers of every size. */
#define AGREE(T, S, U, random_value, precision)                                                 \
  do {                                                                                          \
    int checked = 0;                                                                            \
    for (int n = 0; n < 300000; n++) {                                                          \
      T x = random_value;                                                                       \
      EXPECT(same(roundeven##S(x), rint##S(x)), #T " roundeven(%La)", (long double)x);          \
      for (int d = 0; d < 5; d++) {                                                             \
        T r = reference_##U(x, directions[d]);                                                  \
        unsigned width = 1 + (unsigned)(next_random() % (precision + 2));                       \
        T limit = ldexp##S(1, (int)width - 1);                                                  \
        T expect = r >= -limit && r < limit ? r : (T)NAN;                                       \
        T got = fromfp##S(x, directions[d], width);                                             \
        EXPECT(same(got, expect) && same(fromfpx##S(x, directions[d], width), got),             \
               #T " fromfp(%La, %s, %u) = %La", (long double)x, direction_names[d], width,      \
               (long double)got);                                                               \
        T ulimit = ldexp##S(1, (int)width);                                                     \
        T uexpect = r >= 0 && r < ulimit ? r : (T)NAN;                                          \
        T ugot = ufromfp##S(x, directions[d], width);                                           \
        EXPECT(same(ugot, uexpect) && same(ufromfpx##S(x, directions[d], width), ugot),         \
               #T " ufromfp(%La, %s, %u) = %La", (long double)x, direction_names[d], width,     \
               (long double)ugot);                                                              \
        checked += 4;                                                                           \
      }                                                                                         \
    }                                                                                           \
    printf(#T ": %d random results agree with the reference\n", checked + 300000);              \
  } while (0)

/* A value with a random exponent around the type's precision and random
 * low bits, often a tie (fraction exactly 1/2). */
static double random_double(void) {
  uint64_t r = next_random();
  int exponent = (int)(r % 64) - 4;
  double x = ldexp((double)(r >> 11), exponent - 53);
  if (r & 0x400) x = trunc(x) + 0.5;
  return r & 0x200 ? -x : x;
}
static float random_float(void) {
  uint64_t r = next_random();
  int exponent = (int)(r % 34) - 4;
  float x = ldexpf((float)(uint32_t)(r >> 40), exponent - 24);
  if (r & 0x400) x = truncf(x) + 0.5f;
  return r & 0x200 ? -x : x;
}
static long double random_long_double(void) {
  uint64_t r = next_random(), s = next_random();
  int exponent = (int)(r % 124) - 4;
  long double x = ldexpl((long double)(s >> 7) * 0x1p49L + (long double)(r >> 15), exponent - 113);
  if (r & 0x400) x = truncl(x) + 0.5L;
  return r & 0x200 ? -x : x;
}

/* 3: the boundaries of every width, where a value fits or not. */
#define BOUNDARIES(T, S, precision)                                                             \
  do {                                                                                          \
    int checked = 0;                                                                            \
    for (unsigned w = 1; w <= precision + 2; w++) {                                             \
      T top = ldexp##S(1, (int)w - 1), utop = ldexp##S(1, (int)w);                              \
      T inside[] = {top - 1, -top, utop - 1, 0, -(T)0.0};                                       \
      T outside[] = {top, -top - 1, utop, -1};                                                  \
      for (int d = 0; d < 5; d++) {                                                             \
        EXPECT(top - 1 == top || same(fromfp##S(inside[0], directions[d], w), inside[0]),       \
               #T " fromfp(2^%u-1)", w - 1);                                                    \
        EXPECT(-top - 1 == -top || same(fromfp##S(inside[1], directions[d], w), inside[1]),     \
               #T " fromfp(-2^%u)", w - 1);                                                     \
        EXPECT(utop - 1 == utop || same(ufromfp##S(inside[2], directions[d], w), inside[2]),    \
               #T " ufromfp(2^%u-1)", w);                                                       \
        EXPECT(same(ufromfp##S(inside[3], directions[d], w), 0), #T " ufromfp(0)");             \
        EXPECT(same(ufromfp##S(inside[4], directions[d], w), -0.0L), #T " ufromfp(-0)");        \
        EXPECT(top - 1 == top || isnan(fromfp##S(outside[0], directions[d], w)),                \
               #T " fromfp(2^%u) fits %u bits", w - 1, w);                                      \
        EXPECT(-top - 1 == -top || isnan(fromfp##S(outside[1], directions[d], w)),              \
               #T " fromfp(-2^%u-1) fits %u bits", w - 1, w);                                   \
        EXPECT(isnan(ufromfp##S(outside[2], directions[d], w)), #T " ufromfp(2^%u)", w);        \
        EXPECT(isnan(ufromfp##S(outside[3], directions[d], w)), #T " ufromfp(-1)");             \
        checked += 9;                                                                           \
      }                                                                                         \
    }                                                                                           \
    printf(#T ": %d boundary results correct\n", checked);                                     \
  } while (0)

int main(void) {
  /* 2. roundeven. */
  static const double ties[] = {0.5, 1.5, 2.5, 3.5, -0.5, -1.5, -2.5, 0.49999999999999994,
                                0.0, -0.0, 1.0, 2.0, -7.25, 1e300, 0x1.fffffffffffffp51,
                                0x1p52 + 1, 0x1p-1074, -0x1p-1074, 4503599627370495.5};
  printf("roundeven:");
  for (size_t i = 0; i < sizeof ties / sizeof ties[0]; i++) show(roundeven(ties[i]));
  show(roundeven(INFINITY));
  show(roundeven(-INFINITY));
  show(roundeven(NAN));
  printf("\nroundevenf:");
  for (size_t i = 0; i < 8; i++) show(roundevenf((float)ties[i]));
  show(roundevenf(0x1.fffffep22f));
  show(roundevenf(8388607.5f));
  printf("\nroundevenl:");
  for (size_t i = 0; i < 8; i++) show(roundevenl(ties[i]));
  show(roundevenl(0x1.ffffffffffffffffffffffffffffp111L));
  show(roundevenl(0x1p112L - 0.5L));
  show(roundevenl(0x1p112L - 1.5L));
  printf("\n");

  /* 3 and 4. fromfp on a table. */
  static const double values[] = {2.5, -2.5, 3.7, -3.7, 0.5, -0.5, 127.5, -128.5, 255.5, 1e10, -0.0};
  static const unsigned widths[] = {0, 1, 8, 32};
  for (int d = 0; d < 5; d++) {
    for (size_t k = 0; k < sizeof widths / sizeof widths[0]; k++) {
      printf("%-4s w%-2u fromfp:", direction_names[d], widths[k]);
      for (size_t i = 0; i < sizeof values / sizeof values[0]; i++)
        show(fromfp(values[i], directions[d], widths[k]));
      printf(" | ufromfp:");
      for (size_t i = 0; i < sizeof values / sizeof values[0]; i++)
        show(ufromfp(values[i], directions[d], widths[k]));
      printf("\n");
    }
  }
  printf("special:");
  show(fromfp(INFINITY, FP_INT_DOWNWARD, UINT_MAX));
  show(fromfp(NAN, FP_INT_DOWNWARD, 64));
  show(fromfp(1e300, FP_INT_DOWNWARD, UINT_MAX));
  show(fromfp(-1e300, FP_INT_DOWNWARD, 997));
  show(fromfp(-1e300, FP_INT_DOWNWARD, 998));
  show(fromfpl(0x1p200L, FP_INT_UPWARD, 202));
  show(fromfpf(-0x1p100f, FP_INT_UPWARD, 101));
  show(ufromfp(-3.0, FP_INT_UPWARD, UINT_WIDTH));
  show(ufromfp(-0.5, FP_INT_UPWARD, 1));
  show(fromfp(2.5, 99, 8));
  printf("\n");
  /* C23 7.12.9.10 EXAMPLE 1. */
  printf("example: %d %d\n", (int)fromfp(-2.5, FP_INT_UPWARD, INT_WIDTH),
         (int)fromfp(2.000001, FP_INT_UPWARD, INT_WIDTH));

  AGREE(float, f, floatf, random_float(), 24u);
  AGREE(double, , double, random_double(), 53u);
  AGREE(long double, l, long_doublel, random_long_double(), 113u);
  BOUNDARIES(float, f, 24u);
  BOUNDARIES(double, , 53u);
  BOUNDARIES(long double, l, 113u);

  /* Every function is a real function (7.1.4): through a pointer. */
  double (*volatile pointer)(double, int, unsigned) = ufromfpx;
  printf("through a pointer: %g\n", pointer(7.5, FP_INT_TOWARDZERO, 3));
  printf("%d failures\n", failures);
  return failures != 0;
}
