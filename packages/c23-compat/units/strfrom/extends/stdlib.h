/* strfromd, strfromf and strfroml (C23). Unit "strfrom" of Klisson's C23
 * compatibility module: remove it once the C library provides them.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_STRFROM
#define __KLISSON_C23COMPAT_STRFROM
int strfromd(char *restrict, size_t, const char *restrict, double);
int strfromf(char *restrict, size_t, const char *restrict, float);
int strfroml(char *restrict, size_t, const char *restrict, long double);
#endif
