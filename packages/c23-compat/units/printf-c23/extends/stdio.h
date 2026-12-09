/* printf and its relatives (C23 7.23.6) gain the b and B conversions and the
 * wN and wfN length modifiers, and <stdio.h> gains _PRINTF_NAN_LEN_MAX.
 * Unit "printf-c23" of Klisson's C23 compatibility module: remove it once the
 * C library has these conversions.
 *
 * The C library's functions keep their behaviour for programs built for older
 * standards and for its own code. A C23 program calls replacements instead:
 * these redeclarations give the functions the assembler names of the
 * replacements in libc23compat.a. A replacement hands every format without a
 * C23 conversion straight to the C library's function.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_PRINTF_C23_STDIO
#define __KLISSON_C23COMPAT_PRINTF_C23_STDIO
/* The most characters printf writes for a NaN (7.23.1): the C library writes
 * nan or -nan, never an n-char-sequence, which footnote 311 counts as 4. */
#define _PRINTF_NAN_LEN_MAX 4
int printf(const char *restrict, ...) __asm__("__klisson_c23_printf");
int fprintf(FILE *restrict, const char *restrict, ...) __asm__("__klisson_c23_fprintf");
int sprintf(char *restrict, const char *restrict, ...) __asm__("__klisson_c23_sprintf");
int snprintf(char *restrict, size_t, const char *restrict, ...) __asm__("__klisson_c23_snprintf");
int vprintf(const char *restrict, __builtin_va_list) __asm__("__klisson_c23_vprintf");
int vfprintf(FILE *restrict, const char *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vfprintf");
int vsprintf(char *restrict, const char *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vsprintf");
int vsnprintf(char *restrict, size_t, const char *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vsnprintf");
#endif
