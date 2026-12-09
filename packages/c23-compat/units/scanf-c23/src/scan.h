/* The scanning engine of unit "scanf-c23", shared by scanf.c (CHAR is char)
 * and wscanf.c (CHAR is wchar_t). Before including it, define:
 *
 *   CHAR, TEXT(s), WIDE   as for printf-c23's format.h
 *   INT, END              the type and end-of-file value of getc or getwc
 *   GET(f), UNGET(c, f)   getc and ungetc, or getwc and ungetwc
 *   IS_SPACE(c)           isspace or iswspace
 *   LIBC_FILE             the C library's fscanf or fwscanf
 *   LIBC_STRING           its sscanf or swscanf
 *
 * How it works. needs_c23() tells whether a format uses a conversion whose
 * meaning C23 changed or added: b, i (which now reads the 0b prefix), or a wN
 * or wfN length modifier. If not, the caller hands the whole call to the C
 * library. If so, scan() walks the format itself: it matches white space and
 * ordinary characters, reads the integer conversions above and stores %n
 * counts itself, and hands every other conversion, one at a time, to the C
 * library's fscanf or sscanf, followed by a "%n" that tells how many
 * characters it read.
 *
 * Integers are read the way the C library (musl) reads them, so that a C23
 * program sees the same %i as before, plus 0b. "0x" or "0b" followed by no
 * digit of its base is a matching failure, as musl does for "0x" and as
 * footnote 332 of C23 implies (glibc reads it as 0 instead). A value beyond
 * the range of uintmax_t reads as UINTMAX_MAX, whatever its sign, and sets
 * errno to ERANGE; a value too large for the destination keeps its low bits,
 * both as in musl.
 *
 * Choices where C23 leaves the behaviour undefined, in formats that use one of
 * these conversions: an invalid conversion specification, or a wN or wfN size
 * other than 8, 16, 32 and 64, ends the call as an input failure would (the
 * number of assignments so far, or EOF if none), as the C library does for
 * invalid specifications.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

enum length { NONE, HH, H, L, LL, J, Z, T, BIG_L, W, WF };

/* One conversion specification. */
typedef struct {
  const CHAR *start, *end; /* '%', and past the conversion (or the closing ']') */
  bool suppress;           /* '*' */
  int position;            /* n in "%n$", or 0 */
  int width;               /* 0 when absent */
  bool allocate;           /* POSIX 'm' */
  const CHAR *length_start;
  enum length length;
  int bits;                /* N of wN and wfN */
  CHAR conversion;
  bool c23;                /* read here rather than by the C library */
} spec;

static bool is_digit(CHAR c) { return c >= TEXT('0') && c <= TEXT('9'); }

/* Parses the conversion specification at s ('%', not "%%"). Returns false if
 * it is invalid. */
static bool parse_spec(const CHAR *s, spec *out) {
  spec p = {.start = s};
  s++;
  if (*s == TEXT('*')) {
    p.suppress = true;
    s++;
  } else if (*s >= TEXT('1') && *s <= TEXT('9') && s[1] == TEXT('$')) {
    p.position = (int)(*s - TEXT('0'));
    s += 2;
  }
  for (; is_digit(*s); s++) {
    if (p.width > (INT_MAX - 9) / 10) return false;
    p.width = p.width * 10 + (int)(*s - TEXT('0'));
  }
  if (*s == TEXT('m')) {
    p.allocate = true;
    s++;
  }
  p.length_start = s;
  switch (*s) {
  case TEXT('h'): p.length = s[1] == TEXT('h') ? HH : H; s += p.length == HH ? 2 : 1; break;
  case TEXT('l'): p.length = s[1] == TEXT('l') ? LL : L; s += p.length == LL ? 2 : 1; break;
  case TEXT('j'): p.length = J; s++; break;
  case TEXT('z'): p.length = Z; s++; break;
  case TEXT('t'): p.length = T; s++; break;
  case TEXT('L'): p.length = BIG_L; s++; break;
  case TEXT('w'):
    s++;
    p.length = W;
    if (*s == TEXT('f')) {
      p.length = WF;
      s++;
    }
    if (!is_digit(*s) || *s == TEXT('0')) return false;
    for (; is_digit(*s) && p.bits < 1000; s++) p.bits = p.bits * 10 + (int)(*s - TEXT('0'));
    if (p.bits != 8 && p.bits != 16 && p.bits != 32 && p.bits != 64) return false;
    break;
  default:
    break;
  }
  CHAR c = p.conversion = *s;
  bool integer = c == TEXT('d') || c == TEXT('i') || c == TEXT('o') || c == TEXT('u') ||
                 c == TEXT('x') || c == TEXT('X') || c == TEXT('b');
  if (c == TEXT('\0')) return false;
  if (c == TEXT('[')) {
    s++;
    if (*s == TEXT('^')) s++;
    if (*s == TEXT(']')) s++;
    while (*s != TEXT(']')) {
      if (*s == TEXT('\0')) return false;
      s++;
    }
  }
  p.end = s + 1;
  if (p.length == W || p.length == WF) {
    if (!integer && c != TEXT('n')) return false;
    p.c23 = true;
  } else if (c == TEXT('b') || c == TEXT('i')) {
    /* Integer lengths only: L with an integer is not C. */
    if (p.length == BIG_L) return false;
    p.c23 = true;
  }
  if (p.c23 && p.allocate) return false;
  *out = p;
  return true;
}

/* Whether the format uses b, i, wN or wfN. Stops at the first invalid
 * specification, which the C library then reports as it always has. */
static bool needs_c23(const CHAR *s) {
  while ((s = WIDE ? (const CHAR *)wcschr((const wchar_t *)s, L'%')
                   : (const CHAR *)strchr((const char *)s, '%')) != nullptr) {
    if (s[1] == TEXT('%')) {
      s += 2;
      continue;
    }
    spec p;
    if (!parse_spec(s, &p)) return false;
    if (p.c23) return true;
    s = p.end;
  }
  return false;
}

/* Where the input comes from: a stream, or a string. `limit` is what is left
 * of the current field width, or -1. */
typedef struct {
  FILE *file;
  const CHAR *string;
  size_t consumed;
  int limit;
} source;

static INT get(source *in) {
  if (in->limit == 0) return END;
  INT c;
  if (in->file != nullptr) c = GET(in->file);
  else c = *in->string != TEXT('\0') ? (INT)*in->string++ : END;
  if (c != END) {
    in->consumed++;
    if (in->limit > 0) in->limit--;
  }
  return c;
}

/* Puts back the character get() returned last; nothing for END. */
static void unget(source *in, INT c) {
  if (c == END) return;
  if (in->file != nullptr) UNGET(c, in->file);
  else in->string--;
  in->consumed--;
  if (in->limit >= 0) in->limit++;
}

static void skip_space(source *in) {
  INT c;
  while ((c = get(in)) != END && IS_SPACE(c)) {
  }
  unget(in, c);
}

static int digit_value(INT c) {
  if (c >= TEXT('0') && c <= TEXT('9')) return (int)(c - TEXT('0'));
  if (c >= TEXT('a') && c <= TEXT('z')) return (int)(c - TEXT('a')) + 10;
  if (c >= TEXT('A') && c <= TEXT('Z')) return (int)(c - TEXT('A')) + 10;
  return 99;
}

/* Reads an optionally signed integer in `base` (0 for strtol's rules, which
 * C23 extends with 0b). Returns false for a matching failure: no digit, as
 * after a lone sign or after "0x" or "0b" with no digit of their base. The
 * characters read stay consumed, since a stream can take only one back. */
static bool read_integer(source *in, int base, uintmax_t *result) {
  bool negative = false, digits = false, overflow = false;
  uintmax_t value = 0;
  INT c = get(in);
  if (c == TEXT('+') || c == TEXT('-')) {
    negative = c == TEXT('-');
    c = get(in);
  }
  if ((base == 0 || base == 16 || base == 2) && c == TEXT('0')) {
    c = get(in);
    bool hex = (c == TEXT('x') || c == TEXT('X')) && base != 2;
    bool binary = (c == TEXT('b') || c == TEXT('B')) && base != 16;
    if (hex || binary) {
      base = hex ? 16 : 2;
      c = get(in);
    } else {
      digits = true; /* the 0 itself */
      if (base == 0) base = 8;
    }
  } else if (base == 0) {
    base = 10;
  }
  for (int digit; (digit = digit_value(c)) < base; c = get(in)) {
    digits = true;
    if (value > (UINTMAX_MAX - (uintmax_t)digit) / (uintmax_t)base) overflow = true;
    else value = value * (uintmax_t)base + (uintmax_t)digit;
  }
  unget(in, c);
  if (!digits) return false;
  if (overflow) {
    /* Like musl: the largest value, whatever the sign. */
    errno = ERANGE;
    value = UINTMAX_MAX;
    negative = false;
  }
  *result = negative ? -value : value;
  return true;
}

/* Stores an integer, or a %n count, in the type the length modifier names. */
static void store(const spec *p, void *where, uintmax_t value) {
  if (where == nullptr) return;
  switch (p->length) {
  case NONE: *(int *)where = (int)value; break;
  case HH: *(signed char *)where = (signed char)value; break;
  case H: *(short *)where = (short)value; break;
  case L: *(long *)where = (long)value; break;
  case LL: *(long long *)where = (long long)value; break;
  case J: *(intmax_t *)where = (intmax_t)value; break;
  case Z: *(size_t *)where = (size_t)value; break;
  case T: *(ptrdiff_t *)where = (ptrdiff_t)value; break;
  case W:
    switch (p->bits) {
    case 8: *(int8_t *)where = (int8_t)value; break;
    case 16: *(int16_t *)where = (int16_t)value; break;
    case 32: *(int32_t *)where = (int32_t)value; break;
    default: *(int64_t *)where = (int64_t)value; break;
    }
    break;
  case WF:
    switch (p->bits) {
    case 8: *(int_fast8_t *)where = (int_fast8_t)value; break;
    case 16: *(int_fast16_t *)where = (int_fast16_t)value; break;
    case 32: *(int_fast32_t *)where = (int_fast32_t)value; break;
    default: *(int_fast64_t *)where = (int_fast64_t)value; break;
    }
    break;
  case BIG_L: break;
  }
}

/* The n-th pointer argument, for "%n$". */
static void *numbered(va_list ap, int n) {
  va_list copy;
  va_copy(copy, ap);
  for (int i = 1; i < n; i++) (void)va_arg(copy, void *);
  void *p = va_arg(copy, void *);
  va_end(copy);
  return p;
}

/* Hands one conversion to the C library: "%[*][width][m]<length><conversion>"
 * and "%n". Returns 1 if it succeeded, 0 for a matching failure, EOF for an
 * input failure. */
static int delegate(source *in, const spec *p, void *where) {
  CHAR small[128], *text = small;
  size_t size = (size_t)(p->end - p->length_start) + 32;
  if (size > sizeof small / sizeof small[0]) {
    text = malloc(size * sizeof(CHAR)); /* only for a long scanset */
    if (text == nullptr) return EOF;
  }
  CHAR *t = text;
  *t++ = TEXT('%');
  if (p->suppress) *t++ = TEXT('*');
  if (p->width > 0) {
    CHAR digits[16], *d = digits + 16;
    for (int w = p->width; w != 0; w /= 10) *--d = (CHAR)(TEXT('0') + w % 10);
    while (d < digits + 16) *t++ = *d++;
  }
  if (p->allocate) *t++ = TEXT('m');
  for (const CHAR *s = p->length_start; s < p->end; s++) *t++ = *s;
  *t++ = TEXT('%');
  *t++ = TEXT('n');
  *t = TEXT('\0');
  int read = -1, result;
  if (in->file != nullptr)
    result = p->suppress ? LIBC_FILE(in->file, text, &read) : LIBC_FILE(in->file, text, where, &read);
  else
    result = p->suppress ? LIBC_STRING(in->string, text, &read)
                         : LIBC_STRING(in->string, text, where, &read);
  if (text != small) free(text);
  if (read < 0) return result == EOF ? EOF : 0;
  if (in->file == nullptr) in->string += read;
  in->consumed += (size_t)read;
  return 1;
}

/* The slow path. Returns the number of assignments, or EOF for an input
 * failure before the first one. */
static int scan(source *in, const CHAR *s, va_list ap) {
  va_list list;
  va_copy(list, ap);
  int assigned = 0;
  bool input_failure = false;
  while (*s != TEXT('\0')) {
    in->limit = -1;
    if (IS_SPACE((INT)*s)) {
      while (IS_SPACE((INT)s[1])) s++;
      s++;
      skip_space(in);
      continue;
    }
    if (*s != TEXT('%') || s[1] == TEXT('%')) {
      /* An ordinary character, or "%%", which first skips white space. */
      if (*s == TEXT('%')) {
        s++;
        skip_space(in);
      }
      INT c = get(in);
      if (c != (INT)*s) {
        unget(in, c);
        input_failure = c == END;
        break;
      }
      s++;
      continue;
    }
    spec p;
    if (!parse_spec(s, &p)) {
      input_failure = true;
      break;
    }
    s = p.end;
    void *where = p.suppress ? nullptr : p.position > 0 ? numbered(ap, p.position) : va_arg(list, void *);
    if (p.conversion == TEXT('n')) {
      store(&p, where, in->consumed);
      continue;
    }
    if (!p.c23) {
      int result = delegate(in, &p, where);
      if (result != 1) {
        input_failure = result == EOF;
        break;
      }
      if (where != nullptr) assigned++;
      continue;
    }
    skip_space(in);
    in->limit = p.width > 0 ? p.width : -1;
    INT c = get(in);
    if (c == END) {
      input_failure = true;
      break;
    }
    unget(in, c);
    CHAR k = p.conversion;
    int base = k == TEXT('b') ? 2 : k == TEXT('o') ? 8 : k == TEXT('x') || k == TEXT('X') ? 16
             : k == TEXT('i') ? 0 : 10;
    uintmax_t value;
    if (!read_integer(in, base, &value)) break;
    store(&p, where, value);
    if (where != nullptr) assigned++;
  }
  va_end(list);
  return input_failure && assigned == 0 ? EOF : assigned;
}
