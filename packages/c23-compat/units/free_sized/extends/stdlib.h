/* free_sized and free_aligned_sized (C23). Unit "free_sized" of Citron's C23
 * compatibility module: remove it once the C library provides them.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __CITRON_C23COMPAT_FREE_SIZED
#define __CITRON_C23COMPAT_FREE_SIZED
void free_sized(void *, size_t);
void free_aligned_sized(void *, size_t, size_t);
#endif
