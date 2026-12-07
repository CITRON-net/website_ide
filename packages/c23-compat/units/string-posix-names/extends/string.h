/* memccpy and strndup (C23, from POSIX). Unit "string-posix-names" of Klisson's
 * C23 compatibility module. The C library defines both functions but declares
 * them only for POSIX or GNU programs. Remove the unit once it declares them
 * for C23 too.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_STRING_POSIX_NAMES
#define __KLISSON_C23COMPAT_STRING_POSIX_NAMES
void *memccpy(void *restrict, const void *restrict, int, size_t);
char *strndup(const char *, size_t);
#endif
