/* gmtime_r, localtime_r and timegm (C23, from POSIX and BSD). Unit
 * "time-posix-names" of Klisson's C23 compatibility module. The C library
 * defines all three but declares them only for POSIX, BSD or GNU programs.
 * Remove the unit once it declares them for C23 too.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_TIME_POSIX_NAMES
#define __KLISSON_C23COMPAT_TIME_POSIX_NAMES
struct tm *gmtime_r(const time_t *restrict, struct tm *restrict);
struct tm *localtime_r(const time_t *restrict, struct tm *restrict);
time_t timegm(struct tm *);
#endif
