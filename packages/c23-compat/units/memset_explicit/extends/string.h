/* memset_explicit (C23). Unit "memset_explicit" of Citron's C23 compatibility
 * module: remove it once the C library declares and defines it.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __CITRON_C23COMPAT_MEMSET_EXPLICIT
#define __CITRON_C23COMPAT_MEMSET_EXPLICIT
void *memset_explicit(void *, int, size_t);
#endif
