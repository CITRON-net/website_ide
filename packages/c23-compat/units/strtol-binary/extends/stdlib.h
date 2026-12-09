/* strtol, strtoll, strtoul and strtoull (C23 7.24.1.7) read 0b and 0B.
 * Unit "strtol-binary" of Klisson's C23 compatibility module: remove it once
 * the C library reads the 0b and 0B prefixes itself.
 *
 * C23 lets base 0 and base 2 accept 0b or 0B before binary digits. The C
 * library's functions keep their pre-C23 behaviour, which its own code and
 * programs built for older standards rely on. A C23 program calls replacements
 * instead: these redeclarations give the functions the assembler names of the
 * replacements in libc23compat.a, as glibc 2.38 does with __isoc23_strtol.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_STRTOL_BINARY_STDLIB
#define __KLISSON_C23COMPAT_STRTOL_BINARY_STDLIB
long strtol(const char *restrict, char **restrict, int) __asm__("__klisson_c23_strtol");
long long strtoll(const char *restrict, char **restrict, int) __asm__("__klisson_c23_strtoll");
unsigned long strtoul(const char *restrict, char **restrict, int) __asm__("__klisson_c23_strtoul");
unsigned long long strtoull(const char *restrict, char **restrict, int)
    __asm__("__klisson_c23_strtoull");
#endif
