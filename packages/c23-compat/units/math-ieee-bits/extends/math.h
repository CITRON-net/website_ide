/* C23 nextup, nextdown (7.12.11.5, 7.12.11.6), llogb (7.12.6.10) with
 * FP_LLOGB0 and FP_LLOGBNAN (7.12), canonicalize (7.12.11.7) and the
 * classification macros iscanonical, issignaling, issubnormal and iszero
 * (7.12.3). Unit "math-ieee-bits" of Klisson's C23 compatibility module.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_MATH_IEEE_BITS_MATH
#define __KLISSON_C23COMPAT_MATH_IEEE_BITS_MATH
/* FP_ILOGB0 and FP_ILOGBNAN are INT_MIN in this C library, so 7.12 makes
 * both of these LONG_MIN. */
#define FP_LLOGB0 (-__LONG_MAX__ - 1L)
#define FP_LLOGBNAN (-__LONG_MAX__ - 1L)

/* Every binary encoding of float, double and long double is canonical. The
 * others test the argument's class in its own type, without arithmetic, so
 * a signaling NaN is seen as such and the argument is evaluated once.
 * __builtin_isfpclass also rejects an argument that is not floating. */
#define iscanonical(__x) __builtin_isfpclass((__x), 0x3ff)
#define issignaling(__x) __builtin_isfpclass((__x), 0x001)
#define issubnormal(__x) __builtin_isfpclass((__x), 0x090)
#define iszero(__x) __builtin_isfpclass((__x), 0x060)

double nextup(double);
float nextupf(float);
long double nextupl(long double);
double nextdown(double);
float nextdownf(float);
long double nextdownl(long double);
long int llogb(double);
long int llogbf(float);
long int llogbl(long double);
int canonicalize(double *, const double *);
int canonicalizef(float *, const float *);
int canonicalizel(long double *, const long double *);
#endif
