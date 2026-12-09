/* strtoimax, strtoumax, wcstoimax and wcstoumax (C23 7.8.2.3, 7.8.2.4) read 0b
 * and 0B.
 * Unit "strtol-binary" of Klisson's C23 compatibility module: remove it once
 * the C library reads the 0b and 0B prefixes itself.
 *
 * C23 lets base 0 and base 2 accept 0b or 0B before binary digits. The C
 * library's functions keep their pre-C23 behaviour, which its own code and
 * programs built for older standards rely on. A C23 program calls replacements
 * instead: these redeclarations give the functions the assembler names of the
 * replacements in libc23compat.a, as glibc 2.38 does with __isoc23_strtol.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_STRTOL_BINARY_INTTYPES
#define __KLISSON_C23COMPAT_STRTOL_BINARY_INTTYPES
intmax_t strtoimax(const char *restrict, char **restrict, int) __asm__("__klisson_c23_strtoimax");
uintmax_t strtoumax(const char *restrict, char **restrict, int) __asm__("__klisson_c23_strtoumax");
intmax_t wcstoimax(const wchar_t *restrict, wchar_t **restrict, int)
    __asm__("__klisson_c23_wcstoimax");
uintmax_t wcstoumax(const wchar_t *restrict, wchar_t **restrict, int)
    __asm__("__klisson_c23_wcstoumax");
#endif
