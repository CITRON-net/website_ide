/* C23 roundeven, fromfp, ufromfp, fromfpx and ufromfpx (7.12.9.8 to
 * 7.12.9.11) and the math rounding direction macros (7.12). Unit
 * "math-rounding" of Klisson's C23 compatibility module.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_MATH_ROUNDING_MATH
#define __KLISSON_C23COMPAT_MATH_ROUNDING_MATH
/* Distinct integer constant expressions, usable in #if; the values are
 * glibc's, so that programs see the same numbers on both libraries. */
#define FP_INT_UPWARD 0
#define FP_INT_DOWNWARD 1
#define FP_INT_TOWARDZERO 2
#define FP_INT_TONEARESTFROMZERO 3
#define FP_INT_TONEAREST 4

double roundeven(double);
float roundevenf(float);
long double roundevenl(long double);
double fromfp(double, int, unsigned int);
float fromfpf(float, int, unsigned int);
long double fromfpl(long double, int, unsigned int);
double ufromfp(double, int, unsigned int);
float ufromfpf(float, int, unsigned int);
long double ufromfpl(long double, int, unsigned int);
double fromfpx(double, int, unsigned int);
float fromfpxf(float, int, unsigned int);
long double fromfpxl(long double, int, unsigned int);
double ufromfpx(double, int, unsigned int);
float ufromfpxf(float, int, unsigned int);
long double ufromfpxl(long double, int, unsigned int);
#endif
