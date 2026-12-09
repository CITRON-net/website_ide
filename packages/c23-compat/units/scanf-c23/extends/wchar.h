/* wscanf and its relatives (C23 7.31.2.2) gain the b conversion, the 0b
 * prefix for i, and the wN and wfN length modifiers.
 * Unit "scanf-c23" of Klisson's C23 compatibility module: remove it once the
 * C library reads these itself.
 *
 * The C library's functions keep their behaviour for programs built for older
 * standards and for its own code. A C23 program calls replacements instead:
 * these redeclarations give the functions the assembler names of the
 * replacements in libc23compat.a, as glibc 2.38 does with __isoc23_scanf. A
 * replacement hands every format without b, i, wN or wfN straight to the C
 * library's function.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_SCANF_C23_WCHAR
#define __KLISSON_C23COMPAT_SCANF_C23_WCHAR
int wscanf(const wchar_t *restrict, ...) __asm__("__klisson_c23_wscanf");
int fwscanf(FILE *restrict, const wchar_t *restrict, ...) __asm__("__klisson_c23_fwscanf");
int swscanf(const wchar_t *restrict, const wchar_t *restrict, ...) __asm__("__klisson_c23_swscanf");
int vwscanf(const wchar_t *restrict, __builtin_va_list) __asm__("__klisson_c23_vwscanf");
int vfwscanf(FILE *restrict, const wchar_t *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vfwscanf");
int vswscanf(const wchar_t *restrict, const wchar_t *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vswscanf");
#endif
