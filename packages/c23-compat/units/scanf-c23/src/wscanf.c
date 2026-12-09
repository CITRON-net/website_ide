/* wscanf, fwscanf, swscanf and their v forms for C23 programs: the C
 * library's functions, plus the b conversion, 0b for i, and the wN and wfN
 * length modifiers (C23 7.31.2.2). See scan.h for how.
 * SPDX-License-Identifier: MIT-0 */
#include <stdarg.h>
#include <stdio.h>
#include <wchar.h>
#include <wctype.h>

/* The C library's own functions, by their symbol names: <wchar.h> sends the
 * standard names to the replacements below in C23. */
extern int __klisson_libc_vfwscanf(FILE *restrict, const wchar_t *restrict, va_list)
    __asm__("vfwscanf");
extern int __klisson_libc_vswscanf(const wchar_t *restrict, const wchar_t *restrict, va_list)
    __asm__("vswscanf");
extern int __klisson_libc_fwscanf(FILE *restrict, const wchar_t *restrict, ...) __asm__("fwscanf");
extern int __klisson_libc_swscanf(const wchar_t *restrict, const wchar_t *restrict, ...)
    __asm__("swscanf");

#define CHAR wchar_t
#define TEXT(s) L##s
#define WIDE 1
#define INT wint_t
#define END ((wint_t)WEOF)
#define GET(f) getwc(f)
#define UNGET(c, f) ungetwc(c, f)
#define IS_SPACE(c) ((c) != END && iswspace((wint_t)(c)))
#define LIBC_FILE __klisson_libc_fwscanf
#define LIBC_STRING __klisson_libc_swscanf
#include "scan.h"

#ifdef _REENTRANT
#define LOCK(f) flockfile(f)
#define UNLOCK(f) funlockfile(f)
#else
#define LOCK(f) ((void)(f))
#define UNLOCK(f) ((void)(f))
#endif

int __klisson_c23_vfwscanf(FILE *restrict f, const wchar_t *restrict text, va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vfwscanf(f, text, ap);
  source in = {.file = f};
  LOCK(f);
  int result = scan(&in, text, ap);
  UNLOCK(f);
  return result;
}

int __klisson_c23_vswscanf(const wchar_t *restrict s, const wchar_t *restrict text, va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vswscanf(s, text, ap);
  source in = {.string = s};
  return scan(&in, text, ap);
}

int __klisson_c23_vwscanf(const wchar_t *restrict text, va_list ap) {
  return __klisson_c23_vfwscanf(stdin, text, ap);
}

int __klisson_c23_fwscanf(FILE *restrict f, const wchar_t *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfwscanf(f, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_wscanf(const wchar_t *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfwscanf(stdin, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_swscanf(const wchar_t *restrict s, const wchar_t *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vswscanf(s, text, ap);
  va_end(ap);
  return result;
}
