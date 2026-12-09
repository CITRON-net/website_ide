/* Test for unit "math-ieee-bits" (C23 7.12, 7.12.3, 7.12.6.10 and 7.12.11.5
 * to 7.12.11.7).
 *
 * 1. Exact prototypes; FP_LLOGB0 and FP_LLOGBNAN are LONG_MIN, as 7.12
 *    requires when FP_ILOGB0 and FP_ILOGBNAN are INT_MIN, and usable in #if.
 * 2. iscanonical, issignaling, issubnormal and iszero on every class of
 *    value of each type, against the encoding read bit by bit; each argument
 *    is evaluated once.
 * 3. nextup and nextdown against the neighbouring encoding, computed by
 *    adding or subtracting 1 to the bits, on special values and 200 000
 *    random encodings per type.
 * 4. llogb against ilogb, and its three special results.
 * 5. canonicalize copies every value exactly, quiets a signaling NaN and
 *    returns 0, also when both pointers are the same.
 * SPDX-License-Identifier: MIT-0 */
#include <float.h>
#include <limits.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static_assert(_Generic(&nextup, double (*)(double): 1, default: 0));
static_assert(_Generic(&nextupf, float (*)(float): 1, default: 0));
static_assert(_Generic(&nextupl, long double (*)(long double): 1, default: 0));
static_assert(_Generic(&nextdown, double (*)(double): 1, default: 0));
static_assert(_Generic(&nextdownf, float (*)(float): 1, default: 0));
static_assert(_Generic(&nextdownl, long double (*)(long double): 1, default: 0));
static_assert(_Generic(&llogb, long (*)(double): 1, default: 0));
static_assert(_Generic(&llogbf, long (*)(float): 1, default: 0));
static_assert(_Generic(&llogbl, long (*)(long double): 1, default: 0));
static_assert(_Generic(&canonicalize, int (*)(double *, const double *): 1, default: 0));
static_assert(_Generic(&canonicalizef, int (*)(float *, const float *): 1, default: 0));
static_assert(_Generic(&canonicalizel, int (*)(long double *, const long double *): 1, default: 0));
static_assert(_Generic(iszero(1.0f), int: 1, default: 0) && _Generic(issignaling(1.0L), int: 1, default: 0));

#if FP_LLOGB0 != LONG_MIN || FP_LLOGBNAN != LONG_MIN || FP_ILOGB0 != INT_MIN || FP_ILOGBNAN != INT_MIN
#error "FP_LLOGB0 and FP_LLOGBNAN must follow FP_ILOGB0 and FP_ILOGBNAN (7.12)"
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

/* The encodings, as unsigned integers of the same size. */
typedef unsigned __int128 u128;
static uint32_t bits_f(float x) { uint32_t b; memcpy(&b, &x, sizeof b); return b; }
static uint64_t bits_d(double x) { uint64_t b; memcpy(&b, &x, sizeof b); return b; }
static u128 bits_l(long double x) { u128 b; memcpy(&b, &x, sizeof b); return b; }
static float from_f(uint32_t b) { float x; memcpy(&x, &b, sizeof x); return x; }
static double from_d(uint64_t b) { double x; memcpy(&x, &b, sizeof x); return x; }
static long double from_l(u128 b) { long double x; memcpy(&x, &b, sizeof x); return x; }

/* Each format: sign bit, exponent field, quiet bit (top of the fraction). */
#define FORMAT(S, U, bits, exponent_bits)                                                       \
  static const U sign_##S = (U)1 << (bits - 1);                                                 \
  static const U exponent_##S = (((U)1 << exponent_bits) - 1) << (bits - 1 - exponent_bits);    \
  static const U quiet_##S = (U)1 << (bits - 2 - exponent_bits);                                \
  static const U fraction_##S = ((U)1 << (bits - 1 - exponent_bits)) - 1;                       \
  static int reference_class_##S(U b) { /* 0 zero, 1 subnormal, 2 normal, 3 inf, 4 qnan, 5 snan */ \
    U e = b & exponent_##S, f = b & fraction_##S;                                               \
    if (e == 0) return f == 0 ? 0 : 1;                                                          \
    if (e != exponent_##S) return 2;                                                            \
    if (f == 0) return 3;                                                                       \
    return b & quiet_##S ? 4 : 5;                                                               \
  }                                                                                             \
  /* The next encoding toward +infinity; NaNs and +infinity stay. */                            \
  static U reference_up_##S(U b) {                                                              \
    int c = reference_class_##S(b);                                                             \
    if (c >= 4) return b | quiet_##S;                                                           \
    if (b == exponent_##S) return b;                       /* +infinity */                     \
    if (b == sign_##S) return 1;                           /* -0: smallest subnormal */         \
    return b & sign_##S ? b - 1 : b + 1;                                                        \
  }
FORMAT(f, uint32_t, 32, 8)
FORMAT(d, uint64_t, 64, 11)
FORMAT(l, u128, 128, 15)

static uint64_t state = 0x9E3779B97F4A7C15u;
static uint64_t next_random(void) {
  state ^= state << 13;
  state ^= state >> 7;
  state ^= state << 17;
  return state;
}

/* 2, 3, 4 and 5 for one encoding. */
#define CHECK_ONE(T, S, SUF, encoding)                                                          \
  do {                                                                                          \
    typeof(encoding) b = (encoding);                                                            \
    T x = from_##S(b);                                                                          \
    int c = reference_class_##S(b);                                                             \
    EXPECT(iscanonical(x) && !issignaling(x) == (c != 5) && !issubnormal(x) == (c != 1) &&      \
               !iszero(x) == (c != 0),                                                          \
           #T " class %d of %La", c, (long double)x);                                           \
    T up = nextup##SUF(x), down = nextdown##SUF(x);                                             \
    EXPECT(bits_##S(up) == reference_up_##S(b) || (c >= 4 && isnan(up) && !issignaling(up)),   \
           #T " nextup(%La) = %La", (long double)x, (long double)up);                           \
    T minus = -x;                                                                               \
    T expect_down = -from_##S(reference_up_##S(bits_##S(minus)));                               \
    EXPECT(bits_##S(down) == bits_##S(expect_down) || (c >= 4 && isnan(down) && !issignaling(down)), \
           #T " nextdown(%La) = %La", (long double)x, (long double)down);                       \
    long l = llogb##SUF(x);                                                                     \
    EXPECT(c == 0 ? l == FP_LLOGB0 : c == 3 ? l == LONG_MAX : c >= 4 ? l == FP_LLOGBNAN         \
                                                               : l == ilogb##SUF(x),            \
           #T " llogb(%La) = %ld", (long double)x, l);                                          \
    T copy;                                                                                     \
    int r = canonicalize##SUF(&copy, &x);                                                       \
    EXPECT(r == 0 && (c == 5 ? isnan(copy) && !issignaling(copy) : bits_##S(copy) == b),       \
           #T " canonicalize(%La) class %d: %d, result %016llx%016llx", (long double)x, c, r,       \
           (unsigned long long)((u128)bits_##S(copy) >> 64), (unsigned long long)bits_##S(copy));                                            \
    checked++;                                                                                  \
  } while (0)

#define ALL(T, S, SUF, U, random_bits)                                                          \
  do {                                                                                          \
    int checked = 0;                                                                            \
    U special[] = {0, sign_##S, 1, fraction_##S, fraction_##S + 1, exponent_##S - 1,            \
                   exponent_##S, exponent_##S | quiet_##S, exponent_##S | 1,                    \
                   exponent_##S | fraction_##S, exponent_##S | quiet_##S | 1};                   \
    for (size_t i = 0; i < sizeof special / sizeof special[0]; i++) {                           \
      CHECK_ONE(T, S, SUF, special[i]);                                                         \
      CHECK_ONE(T, S, SUF, special[i] | sign_##S);                                              \
    }                                                                                           \
    for (int n = 0; n < 200000; n++) {                                                          \
      U random_encoding = random_bits;                                                          \
      CHECK_ONE(T, S, SUF, random_encoding);                                                    \
    }                                                                                           \
    printf(#T ": %d encodings correct\n", checked);                                             \
  } while (0)

static void show(long double v) {
  if (isnan(v)) printf(" %snan", issignaling(v) ? "s" : "q");
  else printf(" %La", v);
}

int main(void) {
  /* 1 and the C23 examples of each function. */
  printf("FP_LLOGB0 %ld, FP_LLOGBNAN %ld\n", (long)FP_LLOGB0, (long)FP_LLOGBNAN);
  printf("nextup:");
  show(nextup(1.0));
  show(nextup(-0.0));
  show(nextup(-INFINITY));
  show(nextup(DBL_MAX));
  show(nextupf(1.0f));
  show(nextupl(1.0L));
  printf("\nnextdown:");
  show(nextdown(1.0));
  show(nextdown(0.0));
  show(nextdownf(-FLT_MAX));
  show(nextdownl(0x1p-16382L));
  printf("\nllogb: %ld %ld %ld %ld %ld %ld %ld\n", llogb(1.0), llogb(0x1p-1074), llogbf(0x1p100f),
         llogbl(0x1p-16494L), llogb(0.0), llogb(INFINITY), llogb(NAN));
  double s = __builtin_nans(""), q;
  printf("canonicalize: %d", canonicalize(&q, &s));
  show(q);
  printf(", in place %d", canonicalize(&s, &s));
  show(s);
  printf("\nclassify 0, -0, min subnormal, 1, inf, qnan, snan (float, double, long double):\n");
  float vf[] = {0, -0.0f, 0x1p-149f, 1, INFINITY, NAN, __builtin_nansf("")};
  double vd[] = {0, -0.0, 0x1p-1074, 1, INFINITY, NAN, __builtin_nans("")};
  long double vl[] = {0, -0.0L, 0x1p-16494L, 1, INFINITY, NAN, __builtin_nansl("")};
  for (int i = 0; i < 7; i++)
    printf(" %d%d%d%d %d%d%d%d %d%d%d%d\n", iscanonical(vf[i]), issignaling(vf[i]), issubnormal(vf[i]),
           iszero(vf[i]), iscanonical(vd[i]), issignaling(vd[i]), issubnormal(vd[i]), iszero(vd[i]),
           iscanonical(vl[i]), issignaling(vl[i]), issubnormal(vl[i]), iszero(vl[i]));
  /* Each macro evaluates its argument exactly once. */
  int i = 0;
  double values[5] = {0, 1, 2, 3, 4};
  int sum = iscanonical(values[i++]);
  sum += issignaling(values[i++]);
  sum += issubnormal(values[i++]);
  sum += iszero(values[i++]);
  printf("arguments evaluated: %d (sum %d)\n", i, sum);

  ALL(float, f, f, uint32_t, (uint32_t)next_random());
  ALL(double, d, , uint64_t, next_random());
  ALL(long double, l, l, u128, ((u128)next_random() << 64) | next_random());

  printf("%d failures\n", failures);
  return failures != 0;
}
