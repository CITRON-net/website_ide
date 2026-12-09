/* The functions of unit "math-rounding" for one floating type. The file that
 * includes this defines FLOAT (the type), SUFFIX (nothing, f or l) and
 * MAX_EXP (the type's _MAX_EXP).
 *
 * Everything is exact: trunc, floor, ceil and round are exact, and so are the
 * subtraction and halving below. Nothing depends on the current rounding
 * direction, which C23 requires of roundeven and of fromfp's directions.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <fenv.h>
#include <math.h>

#define NAME2(name, suffix) name##suffix
#define NAME1(name, suffix) NAME2(name, suffix)
#define F(name) NAME1(name, SUFFIX)

/* Ties go to the even neighbour: t is x without its fraction, d the fraction. */
FLOAT F(roundeven)(FLOAT x) {
  FLOAT t = F(trunc)(x);
  FLOAT d = F(fabs)(x - t); /* NaN for an infinite x: t is then returned */
  if (d > (FLOAT)0.5 || (d == (FLOAT)0.5 && F(trunc)(t / 2) != t / 2)) return t + F(copysign)(1, x);
  return t;
}

/* x rounded in the direction rnd names. C23 leaves other values of rnd
 * unspecified; they round to nearest, ties to even. */
static FLOAT F(rounded)(FLOAT x, int rnd) {
  switch (rnd) {
  case FP_INT_UPWARD: return F(ceil)(x);
  case FP_INT_DOWNWARD: return F(floor)(x);
  case FP_INT_TOWARDZERO: return F(trunc)(x);
  case FP_INT_TONEARESTFROMZERO: return F(round)(x);
  default: return F(roundeven)(x);
  }
}

/* The four functions: round, then check that the integer fits a signed or
 * unsigned integer of `width` bits. 2^width is computed exactly, or is
 * infinite when no value of the type can reach it. */
static FLOAT F(from)(FLOAT x, int rnd, unsigned width, bool is_unsigned, bool raise_inexact) {
  FLOAT r = F(rounded)(x, rnd);
  if (width != 0 && !isnan(r)) {
    unsigned bits = is_unsigned ? width : width - 1;
    FLOAT limit = F(ldexp)(1, bits > MAX_EXP ? MAX_EXP : (int)bits);
    if (is_unsigned ? r >= 0 && r < limit : r >= -limit && r < limit) {
#ifdef FE_INEXACT
      if (raise_inexact && r != x) feraiseexcept(FE_INEXACT);
#else
      (void)raise_inexact; /* this target has no floating-point exceptions */
#endif
      return r;
    }
  }
  /* A domain error, reported as math_errhandling says. */
#ifdef FE_INVALID
  if (math_errhandling & MATH_ERREXCEPT) feraiseexcept(FE_INVALID);
#endif
  if (math_errhandling & MATH_ERRNO) errno = EDOM;
  return (FLOAT)NAN;
}

FLOAT F(fromfp)(FLOAT x, int rnd, unsigned int width) { return F(from)(x, rnd, width, false, false); }
FLOAT F(ufromfp)(FLOAT x, int rnd, unsigned int width) { return F(from)(x, rnd, width, true, false); }
FLOAT F(fromfpx)(FLOAT x, int rnd, unsigned int width) { return F(from)(x, rnd, width, false, true); }
FLOAT F(ufromfpx)(FLOAT x, int rnd, unsigned int width) { return F(from)(x, rnd, width, true, true); }
