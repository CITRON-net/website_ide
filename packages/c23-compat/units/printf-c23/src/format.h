/* The formatting engine of unit "printf-c23", shared by printf.c (CHAR is
 * char) and wprintf.c (CHAR is wchar_t). Before including it, define:
 *
 *   CHAR                      the character type
 *   TEXT(s)                   the string or character literal s as CHARs
 *   LIBC_PRINT                the C library's fprintf or fwprintf
 *   LIBC_BUFFER               its snprintf or swprintf
 *   WIDE                      1 for wchar_t, 0 for char
 *
 * How it works. needs_c23() tells whether a format uses a conversion C23
 * added: b or B, or a wN or wfN length modifier. If not, the caller hands the
 * whole call to the C library, so every format an older program could use
 * behaves exactly as before. If so, format() walks the format itself: it
 * writes the literal text, formats the C23 conversions and %n itself, and
 * hands every other conversion, one at a time with its argument, to the C
 * library's fprintf or snprintf (or their wide forms). Those single
 * conversions are rewritten with their width and precision as numbers and
 * without an argument position, so the C library sees only formats it knows.
 *
 * Argument handling follows the C library's (musl's) rules: argument
 * positions ("%2$d") from 1 to NL_ARGMAX, all or none of the conversions
 * numbered, and no gaps between the numbers used.
 *
 * Choices where C23 leaves the behaviour undefined, for formats that use a
 * C23 conversion: an invalid conversion specification, a mix of numbered and
 * unnumbered arguments, a wN or wfN size other than 8, 16, 32 and 64, or a
 * wN with a leading zero writes nothing and returns -1 with errno EINVAL
 * (the C library writes what comes before the invalid part). A count that
 * would exceed INT_MAX returns -1 with errno EOVERFLOW, as the C library does.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

#ifndef NL_ARGMAX
#define NL_ARGMAX 9
#endif

/* Flags, as bits. */
enum { ALTERNATE = 1, ZERO = 2, LEFT = 4, SPACE = 8, PLUS = 16, GROUPED = 32 };

/* Length modifiers. */
enum length { NONE, HH, H, L, LL, J, Z, T, BIG_L, W, WF };

/* How an argument is read with va_arg, and passed on. */
enum type {
  NO_ARGUMENT,
  POINTER,
  INT,
  UNSIGNED,
  LONG,
  UNSIGNED_LONG,
  LONG_LONG,
  UNSIGNED_LONG_LONG,
  SIZE,
  PTRDIFF,
  INTMAX,
  UINTMAX,
  SHORT,
  UNSIGNED_SHORT,
  SIGNED_CHAR,
  UNSIGNED_CHAR,
  POINTER_AS_INTEGER, /* %p */
  DOUBLE,
  LONG_DOUBLE,
  /* wN and wfN: the exact-width (or least-width) and fastest types. */
  INT8, UINT8, INT16, UINT16, INT32, UINT32, INT64, UINT64,
  FAST8, UFAST8, FAST16, UFAST16, FAST32, UFAST32, FAST64, UFAST64,
};

/* One argument, as the C library's printf keeps it: integers in a uintmax_t
 * (signed ones sign-extended), so that one formatter serves every width. */
typedef struct {
  uintmax_t integer;
  long double floating;
  void *pointer;
} argument;

/* One conversion specification. */
typedef struct {
  const CHAR *start, *length_start, *end; /* '%', the length modifier, past the conversion */
  int position;                           /* n in "%n$", or 0 */
  unsigned flags;
  int width;                              /* -1 when absent */
  int width_position;                     /* m in "*m$", 0 for "*", -1 when no '*' */
  int precision;                          /* -1 when absent */
  int precision_position;                 /* as width_position */
  enum length length;
  int bits;                               /* N of wN and wfN */
  CHAR conversion;
  enum type type;
  bool c23;                               /* formatted here rather than by the C library */
} spec;

enum parse { PARSED, INVALID, TOO_LARGE };

static bool is_digit(CHAR c) { return c >= TEXT('0') && c <= TEXT('9'); }

/* Reads a decimal number; -1 if it does not fit in an int. */
static int read_number(const CHAR **s) {
  int value = 0;
  for (; is_digit(**s); (*s)++) {
    int digit = (int)(**s - TEXT('0'));
    value = value < 0 || value > (INT_MAX - digit) / 10 ? -1 : value * 10 + digit;
  }
  return value;
}

/* "n$" at s, with n from 1 to 9 as the C library accepts: returns n and moves
 * past it, or returns 0. */
static int read_position(const CHAR **s) {
  if ((*s)[0] >= TEXT('1') && (*s)[0] <= TEXT('9') && (*s)[1] == TEXT('$')) {
    int position = (int)((*s)[0] - TEXT('0'));
    *s += 2;
    return position;
  }
  return 0;
}

static enum type width_type(int bits, bool fast, bool is_signed) {
  static const enum type exact[] = {INT8, UINT8, INT16, UINT16, INT32, UINT32, INT64, UINT64};
  static const enum type fastest[] = {FAST8, UFAST8, FAST16, UFAST16,
                                      FAST32, UFAST32, FAST64, UFAST64};
  int index = (bits == 8 ? 0 : bits == 16 ? 2 : bits == 32 ? 4 : 6) + (is_signed ? 0 : 1);
  return fast ? fastest[index] : exact[index];
}

/* The argument type of a conversion with a length modifier, following the C
 * library's table and adding b and B; NO_ARGUMENT with *valid false when the
 * pair is not allowed. */
static enum type argument_type(enum length length, CHAR c, bool *valid) {
  *valid = true;
  bool is_signed = c == TEXT('d') || c == TEXT('i');
  bool is_unsigned = c == TEXT('b') || c == TEXT('B') || c == TEXT('o') || c == TEXT('u') ||
                     c == TEXT('x') || c == TEXT('X');
  bool is_float = c == TEXT('a') || c == TEXT('A') || c == TEXT('e') || c == TEXT('E') ||
                  c == TEXT('f') || c == TEXT('F') || c == TEXT('g') || c == TEXT('G');
  switch (length) {
  case NONE:
    if (is_signed || c == TEXT('c')) return INT;
    if (is_unsigned || c == TEXT('C')) return UNSIGNED;
    if (is_float) return DOUBLE;
    if (c == TEXT('s') || c == TEXT('S') || c == TEXT('n')) return POINTER;
    if (c == TEXT('p')) return POINTER_AS_INTEGER;
    if (c == TEXT('m')) return NO_ARGUMENT;
    break;
  case L:
    if (is_signed) return LONG;
    if (is_unsigned) return UNSIGNED_LONG;
    if (is_float) return DOUBLE;
    if (c == TEXT('c')) return UNSIGNED;
    if (c == TEXT('s') || c == TEXT('n')) return POINTER;
    break;
  case LL:
    if (is_signed) return LONG_LONG;
    if (is_unsigned) return UNSIGNED_LONG_LONG;
    if (c == TEXT('n')) return POINTER;
    break;
  case H:
    if (is_signed) return SHORT;
    if (is_unsigned) return UNSIGNED_SHORT;
    if (c == TEXT('n')) return POINTER;
    break;
  case HH:
    if (is_signed) return SIGNED_CHAR;
    if (is_unsigned) return UNSIGNED_CHAR;
    if (c == TEXT('n')) return POINTER;
    break;
  case Z:
  case T:
    if (is_signed) return PTRDIFF;
    if (is_unsigned) return SIZE;
    if (c == TEXT('n')) return POINTER;
    break;
  case J:
    if (is_signed) return INTMAX;
    if (is_unsigned) return UINTMAX;
    if (c == TEXT('n')) return POINTER;
    break;
  case BIG_L:
    if (is_float) return LONG_DOUBLE;
    break;
  case W:
  case WF:
    break;
  }
  *valid = false;
  return NO_ARGUMENT;
}

/* Parses the conversion specification at s, which starts with '%' and is not
 * "%%". */
static enum parse parse_spec(const CHAR *s, spec *out) {
  spec p = {.start = s, .width = -1, .width_position = -1, .precision = -1,
            .precision_position = -1};
  s++;
  p.position = read_position(&s);
  for (;; s++) {
    unsigned flag = *s == TEXT('#') ? ALTERNATE : *s == TEXT('0') ? ZERO : *s == TEXT('-') ? LEFT
                  : *s == TEXT(' ') ? SPACE : *s == TEXT('+') ? PLUS : *s == TEXT('\'') ? GROUPED : 0u;
    if (flag == 0) break;
    p.flags |= flag;
  }
  if (*s == TEXT('*')) {
    s++;
    p.width_position = read_position(&s);
  } else if (is_digit(*s)) {
    p.width = read_number(&s);
    if (p.width < 0) return TOO_LARGE;
  }
  if (*s == TEXT('.')) {
    s++;
    if (*s == TEXT('*')) {
      s++;
      p.precision_position = read_position(&s);
    } else {
      p.precision = read_number(&s); /* "%.d": no digits is 0 */
      if (p.precision < 0) return TOO_LARGE;
    }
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
    /* N is a positive decimal number with no leading zeros. */
    if (!is_digit(*s) || *s == TEXT('0')) return INVALID;
    p.bits = read_number(&s);
    if (p.bits != 8 && p.bits != 16 && p.bits != 32 && p.bits != 64) return INVALID;
    break;
  default:
    break;
  }
  p.conversion = *s;
  if (p.conversion == TEXT('\0')) return INVALID;
  p.end = s + 1;
  CHAR c = p.conversion;
  if (p.length == W || p.length == WF) {
    bool is_signed = c == TEXT('d') || c == TEXT('i');
    bool integer = is_signed || c == TEXT('b') || c == TEXT('B') || c == TEXT('o') ||
                   c == TEXT('u') || c == TEXT('x') || c == TEXT('X');
    if (c == TEXT('n')) p.type = POINTER;
    else if (integer) p.type = width_type(p.bits, p.length == WF, is_signed);
    else return INVALID;
    p.c23 = true;
  } else {
    bool valid;
    p.type = argument_type(p.length, c, &valid);
    if (!valid) return INVALID;
    p.c23 = c == TEXT('b') || c == TEXT('B');
  }
  /* %m takes no argument, so it cannot be numbered. */
  if (p.type == NO_ARGUMENT && p.position != 0) return INVALID;
  *out = p;
  return PARSED;
}

/* Whether the format uses a conversion C23 added. Stops at the first invalid
 * specification: the C library reports it the same way with or without the
 * C23 additions before it. */
static bool needs_c23(const CHAR *s) {
  while ((s = WIDE ? (const CHAR *)wcschr((const wchar_t *)s, L'%')
                   : (const CHAR *)strchr((const char *)s, '%')) != nullptr) {
    if (s[1] == TEXT('%')) {
      s += 2;
      continue;
    }
    spec p;
    if (parse_spec(s, &p) != PARSED) return false;
    if (p.c23) return true;
    s = p.end;
  }
  return false;
}

/* Where the output goes: a stream, or a buffer of `capacity` characters. */
typedef struct {
  FILE *file;
  CHAR *buffer;
  size_t capacity;
  size_t used;  /* characters produced so far, even past the capacity */
  bool failed;  /* a write failed, or wide output did not fit */
} sink;

static void write_text(sink *out, const CHAR *text, size_t n) {
  if (n == 0 || out->failed) return;
  if (out->file != nullptr) {
#if WIDE
    for (size_t i = 0; i < n; i++) {
      if (fputwc((wchar_t)text[i], out->file) == (wint_t)WEOF) {
        out->failed = true;
        return;
      }
    }
#else
    if (fwrite(text, 1, n, out->file) != n) out->failed = true;
#endif
  } else {
    /* Keep the last character of the buffer for the terminating null. */
    for (size_t i = 0; i < n && out->used + i + 1 < out->capacity; i++)
      out->buffer[out->used + i] = text[i];
#if WIDE
    if (out->used + n >= out->capacity) out->failed = true; /* swprintf: no room is an error */
#endif
  }
  out->used += n;
}

static void write_padding(sink *out, CHAR c, size_t n) {
  CHAR block[32];
  for (size_t i = 0; i < sizeof block / sizeof block[0]; i++) block[i] = c;
  while (n > 0 && !out->failed) {
    size_t part = n < sizeof block / sizeof block[0] ? n : sizeof block / sizeof block[0];
    write_text(out, block, part);
    n -= part;
  }
}

/* Reads one argument of the given type. */
static void read_argument(argument *a, enum type type, va_list *ap) {
  switch (type) {
  case NO_ARGUMENT: break;
  case POINTER: a->pointer = va_arg(*ap, void *); break;
  case INT: a->integer = (uintmax_t)va_arg(*ap, int); break;
  case UNSIGNED: a->integer = va_arg(*ap, unsigned int); break;
  case LONG: a->integer = (uintmax_t)va_arg(*ap, long); break;
  case UNSIGNED_LONG: a->integer = va_arg(*ap, unsigned long); break;
  case LONG_LONG: a->integer = (uintmax_t)va_arg(*ap, long long); break;
  case UNSIGNED_LONG_LONG: a->integer = va_arg(*ap, unsigned long long); break;
  case SIZE: a->integer = va_arg(*ap, size_t); break;
  case PTRDIFF: a->integer = (uintmax_t)va_arg(*ap, ptrdiff_t); break;
  case INTMAX: a->integer = (uintmax_t)va_arg(*ap, intmax_t); break;
  case UINTMAX: a->integer = va_arg(*ap, uintmax_t); break;
  /* h and hh: promoted to int, converted back before printing (7.23.6.1). */
  case SHORT: a->integer = (uintmax_t)(short)va_arg(*ap, int); break;
  case UNSIGNED_SHORT: a->integer = (unsigned short)va_arg(*ap, int); break;
  case SIGNED_CHAR: a->integer = (uintmax_t)(signed char)va_arg(*ap, int); break;
  case UNSIGNED_CHAR: a->integer = (unsigned char)va_arg(*ap, int); break;
  case POINTER_AS_INTEGER: a->pointer = va_arg(*ap, void *); break;
  case DOUBLE: a->floating = va_arg(*ap, double); break;
  case LONG_DOUBLE: a->floating = va_arg(*ap, long double); break;
  /* wN and wfN: arguments narrower than int arrive promoted to int (7.23.6.1);
   * their value is converted back to the type. */
#define SMALL(T) (uintmax_t)(T)va_arg(*ap, int)
  case INT8: a->integer = SMALL(int8_t); break;
  case UINT8: a->integer = SMALL(uint8_t); break;
  case INT16: a->integer = SMALL(int16_t); break;
  case UINT16: a->integer = SMALL(uint16_t); break;
#if INT32_MAX < INT_MAX
#error "int32_t is narrower than int: read it promoted, as int16_t is"
#endif
  case INT32: a->integer = (uintmax_t)va_arg(*ap, int32_t); break;
  case UINT32: a->integer = va_arg(*ap, uint32_t); break;
  case INT64: a->integer = (uintmax_t)va_arg(*ap, int64_t); break;
  case UINT64: a->integer = va_arg(*ap, uint64_t); break;
#if INT_FAST8_MAX < INT_MAX
  case FAST8: a->integer = SMALL(int_fast8_t); break;
  case UFAST8: a->integer = SMALL(uint_fast8_t); break;
#else
  case FAST8: a->integer = (uintmax_t)va_arg(*ap, int_fast8_t); break;
  case UFAST8: a->integer = va_arg(*ap, uint_fast8_t); break;
#endif
#if INT_FAST16_MAX < INT_MAX
  case FAST16: a->integer = SMALL(int_fast16_t); break;
  case UFAST16: a->integer = SMALL(uint_fast16_t); break;
#else
  case FAST16: a->integer = (uintmax_t)va_arg(*ap, int_fast16_t); break;
  case UFAST16: a->integer = va_arg(*ap, uint_fast16_t); break;
#endif
  case FAST32: a->integer = (uintmax_t)va_arg(*ap, int_fast32_t); break;
  case UFAST32: a->integer = va_arg(*ap, uint_fast32_t); break;
  case FAST64: a->integer = (uintmax_t)va_arg(*ap, int_fast64_t); break;
  case UFAST64: a->integer = va_arg(*ap, uint_fast64_t); break;
#undef SMALL
  }
}

/* Hands one conversion to the C library. `text` is the conversion rewritten
 * without positions or '*'. Returns the number of characters it produced, or
 * -1. */
static int delegate(sink *out, const CHAR *text, enum type type, const argument *a) {
  size_t room = out->used < out->capacity ? out->capacity - out->used : 0;
  CHAR *at = room > 0 ? out->buffer + out->used : nullptr;
#if WIDE
  /* swprintf cannot measure without writing: without room, the call fails. */
  if (out->file == nullptr && room == 0) return -1;
#endif
#define PASS(value) \
  (out->file != nullptr ? LIBC_PRINT(out->file, text, value) : LIBC_BUFFER(at, room, text, value))
  switch (type) {
  case NO_ARGUMENT:
    return out->file != nullptr ? LIBC_PRINT(out->file, text) : LIBC_BUFFER(at, room, text);
  case POINTER: return PASS(a->pointer);
  case INT:
  case SHORT:
  case SIGNED_CHAR: return PASS((int)(intmax_t)a->integer);
  case UNSIGNED:
  case UNSIGNED_SHORT:
  case UNSIGNED_CHAR: return PASS((unsigned int)a->integer);
  case LONG: return PASS((long)(intmax_t)a->integer);
  case UNSIGNED_LONG: return PASS((unsigned long)a->integer);
  case LONG_LONG: return PASS((long long)(intmax_t)a->integer);
  case UNSIGNED_LONG_LONG: return PASS((unsigned long long)a->integer);
  case SIZE: return PASS((size_t)a->integer);
  case PTRDIFF: return PASS((ptrdiff_t)(intmax_t)a->integer);
  case INTMAX: return PASS((intmax_t)a->integer);
  case UINTMAX: return PASS((uintmax_t)a->integer);
  case POINTER_AS_INTEGER: return PASS(a->pointer);
  case DOUBLE: return PASS((double)a->floating);
  case LONG_DOUBLE: return PASS(a->floating);
  default: return -1; /* wN and wfN are never handed on */
  }
#undef PASS
}

/* Formats an integer conversion C23 added, the way the C library formats
 * the others: sign or 0b/0B prefix, precision as a minimum digit count (0
 * with a zero value prints no digits), then the width. Returns false on
 * overflow. */
static bool format_integer(sink *out, CHAR c, unsigned flags, uintmax_t value, int width,
                           int precision, size_t *count) {
  CHAR digits[sizeof(uintmax_t) * CHAR_BIT];
  CHAR *end = digits + sizeof digits / sizeof digits[0], *first = end;
  const CHAR *prefix = TEXT("");
  size_t prefix_length = 0;
  if (c == TEXT('d') || c == TEXT('i')) {
    if (value > INTMAX_MAX) {
      value = -value;
      prefix = TEXT("-");
      prefix_length = 1;
    } else if (flags & PLUS) {
      prefix = TEXT("+");
      prefix_length = 1;
    } else if (flags & SPACE) {
      prefix = TEXT(" ");
      prefix_length = 1;
    }
  }
  unsigned base = c == TEXT('b') || c == TEXT('B') ? 2 : c == TEXT('o') ? 8
                : c == TEXT('x') || c == TEXT('X') ? 16 : 10;
  const CHAR *symbols = c == TEXT('X') ? TEXT("0123456789ABCDEF") : TEXT("0123456789abcdef");
  for (uintmax_t rest = value; rest != 0; rest /= base) *--first = symbols[rest % base];
  int length = (int)(end - first);
  if ((flags & ALTERNATE) && value != 0) {
    if (c == TEXT('b')) prefix = TEXT("0b"), prefix_length = 2;
    if (c == TEXT('B')) prefix = TEXT("0B"), prefix_length = 2;
    if (c == TEXT('x')) prefix = TEXT("0x"), prefix_length = 2;
    if (c == TEXT('X')) prefix = TEXT("0X"), prefix_length = 2;
  }
  /* '-' and a precision both turn the 0 flag off. */
  if (flags & LEFT) flags &= ~(unsigned)ZERO;
  if (precision >= 0) flags &= ~(unsigned)ZERO;
  /* '#' with o raises the precision so that the first digit is a 0. */
  if ((flags & ALTERNATE) && c == TEXT('o') && precision <= length) precision = length + 1;
  /* The digits printed: none for a zero value with precision 0, else at
   * least one. */
  if (value == 0 && precision == 0) length = 0;
  else if (precision < length + (value == 0)) precision = length + (value == 0);
  if (precision < length) precision = length;
  if (precision > INT_MAX - (int)prefix_length) return false;
  int body = (int)prefix_length + precision;
  if (width < body) width = body;
  if ((size_t)width > INT_MAX - *count) return false;
  size_t padding = (size_t)(width - body);
  if (!(flags & (LEFT | ZERO))) write_padding(out, TEXT(' '), padding);
  write_text(out, prefix, prefix_length);
  if (flags & ZERO) write_padding(out, TEXT('0'), padding);
  write_padding(out, TEXT('0'), (size_t)(precision - length));
  write_text(out, first, (size_t)length);
  if (flags & LEFT) write_padding(out, TEXT(' '), padding);
  *count += (size_t)width;
  return true;
}

/* Stores the count for %n, in the type its length modifier names. */
static void store_count(const spec *p, void *where, int count) {
  switch (p->length) {
  case NONE: *(int *)where = count; break;
  case HH: *(signed char *)where = (signed char)count; break;
  case H: *(short *)where = (short)count; break;
  case L: *(long *)where = count; break;
  case LL: *(long long *)where = count; break;
  case J: *(intmax_t *)where = count; break;
  case Z: *(ptrdiff_t *)where = count; break; /* the signed type of size_t's width */
  case T: *(ptrdiff_t *)where = count; break;
  case W:
    switch (p->bits) {
    case 8: *(int8_t *)where = (int8_t)count; break;
    case 16: *(int16_t *)where = (int16_t)count; break;
    case 32: *(int32_t *)where = count; break;
    default: *(int64_t *)where = count; break;
    }
    break;
  case WF:
    switch (p->bits) {
    case 8: *(int_fast8_t *)where = (int_fast8_t)count; break;
    case 16: *(int_fast16_t *)where = (int_fast16_t)count; break;
    case 32: *(int_fast32_t *)where = (int_fast32_t)count; break;
    default: *(int_fast64_t *)where = count; break;
    }
    break;
  case BIG_L: break;
  }
}

/* Writes "%[flags][width][.precision][length]c" for the C library. */
static void rewrite(const spec *p, int width, unsigned flags, int precision, CHAR *text) {
  static const CHAR flag_characters[] = TEXT("#0- +'");
  CHAR *t = text;
  *t++ = TEXT('%');
  for (int i = 0; i < 6; i++)
    if (flags & (1u << i)) *t++ = flag_characters[i];
  CHAR number[16];
  for (int pass = 0; pass < 2; pass++) {
    int value = pass == 0 ? width : precision;
    if (value < 0) continue;
    if (pass == 1) *t++ = TEXT('.');
    CHAR *n = number + 16;
    do *--n = (CHAR)(TEXT('0') + value % 10); while ((value /= 10) != 0);
    while (n < number + 16) *t++ = *n++;
  }
  for (const CHAR *s = p->length_start; s < p->end; s++) *t++ = *s;
  *t = TEXT('\0');
}

/* The slow path: formats with at least one C23 conversion. Returns the count,
 * or -1 with errno set. */
static int format(sink *out, const CHAR *format_text, va_list ap) {
  va_list list;
  va_copy(list, ap);
  /* First pass: validate everything and find the numbered arguments. */
  enum type types[NL_ARGMAX + 1] = {};
  argument numbered[NL_ARGMAX + 1] = {};
  int numbering = -1; /* -1 unknown, 0 sequential, 1 numbered */
  int error = 0;
  for (const CHAR *s = format_text; *s != TEXT('\0') && error == 0;) {
    if (*s != TEXT('%')) {
      s++;
      continue;
    }
    if (s[1] == TEXT('%')) {
      s += 2;
      continue;
    }
    spec p;
    enum parse result = parse_spec(s, &p);
    if (result != PARSED) {
      error = result == TOO_LARGE ? EOVERFLOW : EINVAL;
      break;
    }
    bool uses_numbers = p.position != 0 || p.width_position > 0 || p.precision_position > 0;
    bool uses_sequence = (p.position == 0 && p.type != NO_ARGUMENT) || p.width_position == 0 ||
                         p.precision_position == 0;
    if (uses_numbers && uses_sequence) error = EINVAL;
    else if (uses_numbers || uses_sequence) {
      int mode = uses_numbers ? 1 : 0;
      if (numbering >= 0 && numbering != mode) error = EINVAL;
      numbering = mode;
    }
    if (p.width_position > 0) types[p.width_position] = INT;
    if (p.precision_position > 0) types[p.precision_position] = INT;
    if (p.position > 0) types[p.position] = p.type;
    s = p.end;
  }
  if (error == 0 && numbering == 1) {
    /* Numbered arguments: 1 to some n, with no gaps, read in order. */
    int last = 1;
    while (last <= NL_ARGMAX && types[last] != NO_ARGUMENT) last++;
    for (int i = last; i <= NL_ARGMAX; i++)
      if (types[i] != NO_ARGUMENT) error = EINVAL;
    for (int i = 1; i < last && error == 0; i++) read_argument(&numbered[i], types[i], &list);
  }
  if (error != 0) {
    va_end(list);
    errno = error;
    return -1;
  }

  /* Second pass: write. */
  size_t count = 0;
  for (const CHAR *s = format_text; *s != TEXT('\0');) {
    if (out->failed) break;
    const CHAR *literal = s;
    while (*s != TEXT('\0') && !(s[0] == TEXT('%') && s[1] != TEXT('%'))) s += s[0] == TEXT('%') ? 2 : 1;
    /* Literal text, with each "%%" written as one '%'. */
    for (const CHAR *t = literal; t < s;) {
      const CHAR *stop = t;
      while (stop < s && *stop != TEXT('%')) stop++;
      size_t n = (size_t)(stop - t) + (stop < s ? 1 : 0);
      if (n > INT_MAX - count) goto overflow;
      write_text(out, t, n);
      count += n;
      t = stop < s ? stop + 2 : stop;
    }
    if (*s == TEXT('\0')) break;
    spec p;
    (void)parse_spec(s, &p);
    s = p.end;
    int width = p.width, precision = p.precision;
    unsigned flags = p.flags;
    argument value = {};
    if (p.width_position >= 0) {
      width = p.width_position > 0 ? (int)(intmax_t)numbered[p.width_position].integer
                                   : va_arg(list, int);
      if (width < 0) {
        if (width == INT_MIN) goto overflow;
        flags |= LEFT;
        width = -width;
      }
    }
    if (p.precision_position >= 0) {
      precision = p.precision_position > 0 ? (int)(intmax_t)numbered[p.precision_position].integer
                                           : va_arg(list, int);
      if (precision < 0) precision = -1; /* a negative precision is taken as absent */
    }
    if (p.position > 0) value = numbered[p.position];
    else read_argument(&value, p.type, &list);

    if (p.conversion == TEXT('n')) {
      store_count(&p, value.pointer, (int)count);
    } else if (p.c23) {
      if (!format_integer(out, p.conversion, flags, value.integer, width, precision, &count))
        goto overflow;
    } else {
      CHAR text[64];
      rewrite(&p, width, flags, precision, text);
      int n = delegate(out, text, p.type, &value);
      if (n < 0) {
        out->failed = true;
        break;
      }
      if ((size_t)n > INT_MAX - count) goto overflow;
      out->used += (size_t)n;
      count += (size_t)n;
    }
  }
  va_end(list);
  return out->failed ? -1 : (int)count;
overflow:
  va_end(list);
  errno = EOVERFLOW;
  return -1;
}
