/* C23 fmaximum, fminimum, fmaximum_mag, fminimum_mag, fmaximum_num,
 * fminimum_num, fmaximum_mag_num and fminimum_mag_num (7.12.12.4 to
 * 7.12.12.11): the maximum and minimum operations of ISO/IEC 60559:2019.
 * Unit "math-minmax" of Klisson's C23 compatibility module.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_MATH_MINMAX_MATH
#define __KLISSON_C23COMPAT_MATH_MINMAX_MATH
/* Clang 21 knows fmaximum_num and fminimum_num as builtins, and crashes when
 * it lowers the long double ones for WebAssembly (no instruction or library
 * call for a 128-bit maximumNumber). An assembler name, here the function's
 * own, makes Clang treat the declaration as a plain function, which this unit
 * defines. Remove it once the pinned Clang compiles __builtin_fmaximum_numl. */
double fmaximum(double, double);
float fmaximumf(float, float);
long double fmaximuml(long double, long double);
double fminimum(double, double);
float fminimumf(float, float);
long double fminimuml(long double, long double);
double fmaximum_mag(double, double);
float fmaximum_magf(float, float);
long double fmaximum_magl(long double, long double);
double fminimum_mag(double, double);
float fminimum_magf(float, float);
long double fminimum_magl(long double, long double);
double fmaximum_num(double, double);
float fmaximum_numf(float, float);
long double fmaximum_numl(long double, long double) __asm__("fmaximum_numl");
double fminimum_num(double, double);
float fminimum_numf(float, float);
long double fminimum_numl(long double, long double) __asm__("fminimum_numl");
double fmaximum_mag_num(double, double);
float fmaximum_mag_numf(float, float);
long double fmaximum_mag_numl(long double, long double);
double fminimum_mag_num(double, double);
float fminimum_mag_numf(float, float);
long double fminimum_mag_numl(long double, long double);
#endif
