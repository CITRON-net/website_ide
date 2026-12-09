/* scanf and its relatives (C23 7.23.6.2) gain the b conversion, the 0b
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
#ifndef __KLISSON_C23COMPAT_SCANF_C23_STDIO
#define __KLISSON_C23COMPAT_SCANF_C23_STDIO
int scanf(const char *restrict, ...) __asm__("__klisson_c23_scanf");
int fscanf(FILE *restrict, const char *restrict, ...) __asm__("__klisson_c23_fscanf");
int sscanf(const char *restrict, const char *restrict, ...) __asm__("__klisson_c23_sscanf");
int vscanf(const char *restrict, __builtin_va_list) __asm__("__klisson_c23_vscanf");
int vfscanf(FILE *restrict, const char *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vfscanf");
int vsscanf(const char *restrict, const char *restrict, __builtin_va_list)
    __asm__("__klisson_c23_vsscanf");
#endif
