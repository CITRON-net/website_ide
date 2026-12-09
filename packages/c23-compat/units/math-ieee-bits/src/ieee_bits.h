/* The functions of unit "math-ieee-bits" for one floating type. The file
 * that includes this defines FLOAT (the type), SUFFIX (nothing, f or l) and
 * MANT_DIG (the type's _MANT_DIG).
 * SPDX-License-Identifier: MIT-0 */
#include <float.h>
#include <limits.h>
#include <math.h>
#include <string.h>

#define NAME2(name, suffix) name##suffix
#define NAME1(name, suffix) NAME2(name, suffix)
#define F(name) NAME1(name, SUFFIX)

/* The next value toward +infinity: nextafter gives it, including from -0
 * (the smallest subnormal), -infinity (the most negative finite value),
 * +infinity (itself) and a NaN (a quiet NaN). */
FLOAT F(nextup)(FLOAT x) { return F(nextafter)(x, (FLOAT)INFINITY); }

/* 7.12.11.6: nextdown(x) is -nextup(-x). */
FLOAT F(nextdown)(FLOAT x) { return -F(nextup)(-x); }

long int F(llogb)(FLOAT x) {
  if (x == 0) return FP_LLOGB0;
  if (isnan(x)) return FP_LLOGBNAN;
  if (isinf(x)) return LONG_MAX;
  return F(ilogb)(x); /* finite and non-zero: the exponent fits an int */
}

/* Every encoding of these binary formats is canonical, so a canonical result
 * is always stored. A signaling NaN becomes quiet by setting its quiet bit,
 * the most significant bit of the fraction, which keeps its sign and payload.
 * (Arithmetic would not do: the software long double addition can return a
 * signaling NaN unchanged.) */
static_assert(__BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__, "the quiet bit is found by byte");
int F(canonicalize)(FLOAT *cx, const FLOAT *x) {
  unsigned char bytes[sizeof(FLOAT)];
  memcpy(bytes, x, sizeof bytes);
  FLOAT value;
  memcpy(&value, bytes, sizeof value);
  if (issignaling(value)) {
    enum { QUIET_BIT = MANT_DIG - 2 }; /* counted from the least significant bit */
    bytes[QUIET_BIT / 8] |= (unsigned char)(1u << (QUIET_BIT % 8));
  }
  memcpy(cx, bytes, sizeof bytes);
  return 0;
}
