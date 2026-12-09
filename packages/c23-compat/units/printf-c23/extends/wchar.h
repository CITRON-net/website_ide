/* wprintf and its relatives (C23 7.31.2) gain the b and B conversions and the
 * wN and wfN length modifiers.
 * Unit "printf-c23" of Klisson's C23 compatibility module: remove it once the
 * C library has these conversions.
 *
 * The C library's functions keep their behaviour for programs built for older
 * standards and for its own code. A C23 program calls replacements instead:
 * these redeclarations give the functions the assembler names of the
 * replacements in libc23compat.a. A replacement hands every format without a
 * C23 conversion straight to the C library's function.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_PRINTF_C23_WCHAR
#define __KLISSON_C23COMPAT_PRINTF_C23_WCHAR
int wprintf(const wchar_t *restrict, ...) __asm__("__klisson_c23_wprintf");
int fwprintf(FILE *restrict, const wchar_t *restrict, ...) __asm__("__klisson_c23_fwprintf");
int swprintf(wchar_t *restrict, size_t, const wchar_t *restrict, ...)
    __asm__("__klisson_c23_swprintf");
int vwprintf(const wchar_t *restrict, __builtin_va_list) __asm__("__klisson_c23_vwprintf");
int vfwprintf(FILE *restrict, const wchar_t *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vfwprintf");
int vswprintf(wchar_t *restrict, size_t, const wchar_t *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vswprintf");
#endif
