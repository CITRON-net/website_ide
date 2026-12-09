/* Test for unit "float-snan" (C23 5.2.5.3.3).
 *
 * 1. *_IS_IEC_60559 are 1, usable in #if, and the types really have the
 *    precision and exponent range of binary32, binary64 and binary128.
 * 2. FLT_SNAN, DBL_SNAN and LDBL_SNAN have their types, are signaling NaNs,
 *    and initialize static, automatic and constexpr objects with a signaling
 *    NaN, also behind a unary + or - (5.2.5.3.3 paragraph 28).
 * SPDX-License-Identifier: MIT-0 */
#include <float.h>
#include <math.h>
#include <stdio.h>

#if FLT_IS_IEC_60559 != 1 || DBL_IS_IEC_60559 != 1 || LDBL_IS_IEC_60559 != 1
#error "*_IS_IEC_60559"
#endif
static_assert(FLT_MANT_DIG == 24 && FLT_MIN_EXP == -125 && FLT_MAX_EXP == 128, "binary32");
static_assert(DBL_MANT_DIG == 53 && DBL_MIN_EXP == -1021 && DBL_MAX_EXP == 1024, "binary64");
static_assert(LDBL_MANT_DIG == 113 && LDBL_MIN_EXP == -16381 && LDBL_MAX_EXP == 16384, "binary128");

#if !defined(FLT_SNAN) || !defined(DBL_SNAN) || !defined(LDBL_SNAN)
#error "signaling NaN macros"
#endif
static_assert(_Generic(FLT_SNAN, float: 1, default: 0));
static_assert(_Generic(DBL_SNAN, double: 1, default: 0));
static_assert(_Generic(LDBL_SNAN, long double: 1, default: 0));

static float static_f = FLT_SNAN;
static double static_d = -DBL_SNAN;
static long double static_l = +LDBL_SNAN;
constexpr float constexpr_f = -FLT_SNAN;
constexpr double constexpr_d = DBL_SNAN;
constexpr long double constexpr_l = LDBL_SNAN;

/* What kind of value x is. */
#define KIND(x) (__builtin_issignaling(x) ? "signaling" : isnan(x) ? "quiet" : "number")

int main(void) {
  float auto_f = FLT_SNAN;
  double auto_d = DBL_SNAN;
  long double auto_l = -LDBL_SNAN;
  printf("IS_IEC_60559: %d %d %d\n", FLT_IS_IEC_60559, DBL_IS_IEC_60559, LDBL_IS_IEC_60559);
  printf("macros: %s %s %s\n", KIND(FLT_SNAN), KIND(DBL_SNAN), KIND(LDBL_SNAN));
  printf("static: %s %s%s %s\n", KIND(static_f), signbit(static_d) ? "-" : "+", KIND(static_d),
         KIND(static_l));
  printf("constexpr: %s%s %s %s\n", signbit(constexpr_f) ? "-" : "+", KIND(constexpr_f),
         KIND(constexpr_d), KIND(constexpr_l));
  printf("automatic: %s %s %s%s\n", KIND(auto_f), KIND(auto_d), signbit(auto_l) ? "-" : "+",
         KIND(auto_l));
  /* Arithmetic quiets them, as ISO/IEC 60559 requires (not for long double,
   * whose software arithmetic may keep the NaN signaling: not tested). */
  volatile float vf = FLT_SNAN;
  volatile double vd = DBL_SNAN;
  printf("after arithmetic: %s %s\n", KIND(vf * 1), KIND(vd + 0));
  return 0;
}
