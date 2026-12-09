/* printf, fprintf, sprintf, snprintf and their v forms for C23 programs: the
 * C library's functions, plus the b and B conversions and the wN and wfN
 * length modifiers (C23 7.23.6.1). See format.h for how.
 * SPDX-License-Identifier: MIT-0 */
#include <limits.h>
#include <stdarg.h>
#include <stdio.h>

/* The C library's own functions, by their symbol names: <stdio.h> sends the
 * standard names to the replacements below in C23. */
extern int __klisson_libc_vfprintf(FILE *restrict, const char *restrict, va_list)
    __asm__("vfprintf");
extern int __klisson_libc_vsnprintf(char *restrict, size_t, const char *restrict, va_list)
    __asm__("vsnprintf");
extern int __klisson_libc_fprintf(FILE *restrict, const char *restrict, ...) __asm__("fprintf");
extern int __klisson_libc_snprintf(char *restrict, size_t, const char *restrict, ...)
    __asm__("snprintf");

#define CHAR char
#define TEXT(s) s
#define WIDE 0
#define LIBC_PRINT __klisson_libc_fprintf
#define LIBC_BUFFER __klisson_libc_snprintf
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

int __klisson_c23_vfprintf(FILE *restrict f, const char *restrict text, va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vfprintf(f, text, ap);
  sink out = {.file = f};
  LOCK(f);
  int result = format(&out, text, ap);
  UNLOCK(f);
  return result;
}

int __klisson_c23_vsnprintf(char *restrict s, size_t n, const char *restrict text, va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vsnprintf(s, n, text, ap);
  sink out = {.buffer = s, .capacity = n};
  int result = format(&out, text, ap);
  if (n > 0) s[out.used < n ? out.used : n - 1] = '\0';
  return result;
}

/* As in the C library, vsprintf is vsnprintf with a size of INT_MAX. */
int __klisson_c23_vsprintf(char *restrict s, const char *restrict text, va_list ap) {
  return __klisson_c23_vsnprintf(s, INT_MAX, text, ap);
}

int __klisson_c23_vprintf(const char *restrict text, va_list ap) {
  return __klisson_c23_vfprintf(stdout, text, ap);
}

int __klisson_c23_fprintf(FILE *restrict f, const char *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfprintf(f, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_printf(const char *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfprintf(stdout, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_snprintf(char *restrict s, size_t n, const char *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vsnprintf(s, n, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_sprintf(char *restrict s, const char *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vsnprintf(s, INT_MAX, text, ap);
  va_end(ap);
  return result;
}
