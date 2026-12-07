/* timespec_getres (C23). Unit "timespec_getres" of Citron's C23 compatibility
 * module: remove it once the C library provides it.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __CITRON_C23COMPAT_TIMESPEC_GETRES
#define __CITRON_C23COMPAT_TIMESPEC_GETRES
int timespec_getres(struct timespec *, int);
#endif
