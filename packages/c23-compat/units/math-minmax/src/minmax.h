/* The functions of unit "math-minmax" for one floating type. The file that
 * includes this defines FLOAT (the type) and SUFFIX (nothing, f or l).
 *
 * Unlike fmax and fmin, these order -0 below +0 (7.12.12.4). The plain and
 * _mag forms return a NaN when either argument is one; the _num forms return
 * the number when only one argument is a NaN, quiet or signaling (F.10.9.5).
 * A NaN result is x + y, which quiets a signaling NaN. This target has no
 * floating-point exceptions, so "invalid" for a signaling NaN is not raised.
 * SPDX-License-Identifier: MIT-0 */
#include <math.h>

#define NAME2(name, suffix) name##suffix
#define NAME1(name, suffix) NAME2(name, suffix)
#define F(name) NAME1(name, SUFFIX)

/* Numbers only: the larger, with +0 above -0. */
static inline FLOAT F(larger)(FLOAT x, FLOAT y) {
  if (x == y) return signbit(x) ? y : x;
  return x > y ? x : y;
}
static inline FLOAT F(smaller)(FLOAT x, FLOAT y) {
  if (x == y) return signbit(x) ? x : y;
  return x < y ? x : y;
}
/* Numbers only: the one of larger (smaller) magnitude, else as above. */
static inline FLOAT F(larger_mag)(FLOAT x, FLOAT y) {
  FLOAT ax = F(fabs)(x), ay = F(fabs)(y);
  return ax > ay ? x : ay > ax ? y : F(larger)(x, y);
}
static inline FLOAT F(smaller_mag)(FLOAT x, FLOAT y) {
  FLOAT ax = F(fabs)(x), ay = F(fabs)(y);
  return ax < ay ? x : ay < ax ? y : F(smaller)(x, y);
}

#define EITHER_NAN(name, operation)                                                             \
  FLOAT F(name)(FLOAT x, FLOAT y) { return isnan(x) || isnan(y) ? x + y : operation(x, y); }
#define NUMBER_WINS(name, operation)                                                            \
  FLOAT F(name)(FLOAT x, FLOAT y) {                                                             \
    if (isnan(x)) return isnan(y) ? x + y : y;                                                  \
    if (isnan(y)) return x;                                                                     \
    return operation(x, y);                                                                     \
  }

EITHER_NAN(fmaximum, F(larger))
EITHER_NAN(fminimum, F(smaller))
EITHER_NAN(fmaximum_mag, F(larger_mag))
EITHER_NAN(fminimum_mag, F(smaller_mag))
NUMBER_WINS(fmaximum_num, F(larger))
NUMBER_WINS(fminimum_num, F(smaller))
NUMBER_WINS(fmaximum_mag_num, F(larger_mag))
NUMBER_WINS(fminimum_mag_num, F(smaller_mag))
