/* wprintf, fwprintf, swprintf and their v forms for C23 programs: the C
 * library's functions, plus the b and B conversions and the wN and wfN length
 * modifiers (C23 7.31.2.1). See format.h for how.
 * SPDX-License-Identifier: MIT-0 */
#include <stdarg.h>
#include <stdio.h>
#include <wchar.h>

/* The C library's own functions, by their symbol names: <wchar.h> sends the
 * standard names to the replacements below in C23. */
extern int __klisson_libc_vfwprintf(FILE *restrict, const wchar_t *restrict, va_list)
    __asm__("vfwprintf");
extern int __klisson_libc_vswprintf(wchar_t *restrict, size_t, const wchar_t *restrict, va_list)
    __asm__("vswprintf");
extern int __klisson_libc_fwprintf(FILE *restrict, const wchar_t *restrict, ...)
    __asm__("fwprintf");
extern int __klisson_libc_swprintf(wchar_t *restrict, size_t, const wchar_t *restrict, ...)
    __asm__("swprintf");

#define CHAR wchar_t
#define TEXT(s) L##s
#define WIDE 1
#define LIBC_PRINT __klisson_libc_fwprintf
#define LIBC_BUFFER __klisson_libc_swprintf
#include "format.h"

/* The C library locks a stream for a whole call only where threads exist
 * (_REENTRANT, as in wasm32-wasip1-threads); wasm32-wasip1 has none. */
#ifdef _REENTRANT
#define LOCK(f) flockfile(f)
#define UNLOCK(f) funlockfile(f)
#else
#define LOCK(f) ((void)(f))
#define UNLOCK(f) ((void)(f))
#endif

int __klisson_c23_vfwprintf(FILE *restrict f, const wchar_t *restrict text, va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vfwprintf(f, text, ap);
  sink out = {.file = f};
  LOCK(f);
  int result = format(&out, text, ap);
  UNLOCK(f);
  return result;
}

/* Like the C library's: -1 when the output and its null do not fit in n. */
int __klisson_c23_vswprintf(wchar_t *restrict s, size_t n, const wchar_t *restrict text,
                            va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vswprintf(s, n, text, ap);
  if (n == 0) return -1;
  sink out = {.buffer = s, .capacity = n};
  int result = format(&out, text, ap);
  s[out.used < n ? out.used : n - 1] = L'\0';
  return out.failed ? -1 : result;
}

int __klisson_c23_vwprintf(const wchar_t *restrict text, va_list ap) {
  return __klisson_c23_vfwprintf(stdout, text, ap);
}

int __klisson_c23_fwprintf(FILE *restrict f, const wchar_t *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfwprintf(f, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_wprintf(const wchar_t *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfwprintf(stdout, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_swprintf(wchar_t *restrict s, size_t n, const wchar_t *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vswprintf(s, n, text, ap);
  va_end(ap);
  return result;
}
