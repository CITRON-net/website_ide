/* scanf, fscanf, sscanf and their v forms for C23 programs: the C library's
 * functions, plus the b conversion, 0b for i, and the wN and wfN length
 * modifiers (C23 7.23.6.2). See scan.h for how.
 * SPDX-License-Identifier: MIT-0 */
#include <ctype.h>
#include <stdarg.h>
#include <stdio.h>

/* The C library's own functions, by their symbol names: <stdio.h> sends the
 * standard names to the replacements below in C23. */
extern int __klisson_libc_vfscanf(FILE *restrict, const char *restrict, va_list) __asm__("vfscanf");
extern int __klisson_libc_vsscanf(const char *restrict, const char *restrict, va_list)
    __asm__("vsscanf");
extern int __klisson_libc_fscanf(FILE *restrict, const char *restrict, ...) __asm__("fscanf");
extern int __klisson_libc_sscanf(const char *restrict, const char *restrict, ...) __asm__("sscanf");

#define CHAR char
#define TEXT(s) s
#define WIDE 0
#define INT int
#define END EOF
#define GET(f) getc(f)
#define UNGET(c, f) ungetc(c, f)
#define IS_SPACE(c) ((c) != EOF && isspace((unsigned char)(c)))
#define LIBC_FILE __klisson_libc_fscanf
#define LIBC_STRING __klisson_libc_sscanf
#include "scan.h"

/* As in printf-c23: the C library locks a stream for a whole call only where
 * threads exist. */
#ifdef _REENTRANT
#define LOCK(f) flockfile(f)
#define UNLOCK(f) funlockfile(f)
#else
#define LOCK(f) ((void)(f))
#define UNLOCK(f) ((void)(f))
#endif

int __klisson_c23_vfscanf(FILE *restrict f, const char *restrict text, va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vfscanf(f, text, ap);
  source in = {.file = f};
  LOCK(f);
  int result = scan(&in, text, ap);
  UNLOCK(f);
  return result;
}

int __klisson_c23_vsscanf(const char *restrict s, const char *restrict text, va_list ap) {
  if (!needs_c23(text)) return __klisson_libc_vsscanf(s, text, ap);
  source in = {.string = s};
  return scan(&in, text, ap);
}

int __klisson_c23_vscanf(const char *restrict text, va_list ap) {
  return __klisson_c23_vfscanf(stdin, text, ap);
}

int __klisson_c23_fscanf(FILE *restrict f, const char *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfscanf(f, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_scanf(const char *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vfscanf(stdin, text, ap);
  va_end(ap);
  return result;
}

int __klisson_c23_sscanf(const char *restrict s, const char *restrict text, ...) {
  va_list ap;
  va_start(ap, text);
  int result = __klisson_c23_vsscanf(s, text, ap);
  va_end(ap);
  return result;
}
