/* Test for unit "strtol-binary" (C23 7.8.2.3, 7.8.2.4, 7.24.1.7 and
 * 7.31.4.2.4): the twelve functions read 0b and 0B for base 0 and base 2,
 * with signs, white space, every end position, overflow at each type's own
 * limits and errno, and still read every other input as before. Each line
 * shows the six narrow results, then checks that the wide functions agree.
 * Values at a type's limits print as MIN or MAX, so the output does not depend
 * on the widths of long and long long. crosscheck.c compares these cases, and
 * random ones, with glibc.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <inttypes.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

/* C23's prototypes, unchanged by the replacement. */
static_assert(_Generic(&strtol, long (*)(const char *, char **, int): 1, default: 0));
static_assert(_Generic(&strtoll, long long (*)(const char *, char **, int): 1, default: 0));
static_assert(_Generic(&strtoul, unsigned long (*)(const char *, char **, int): 1, default: 0));
static_assert(_Generic(&strtoull, unsigned long long (*)(const char *, char **, int): 1, default: 0));
static_assert(_Generic(&strtoimax, intmax_t (*)(const char *, char **, int): 1, default: 0));
static_assert(_Generic(&strtoumax, uintmax_t (*)(const char *, char **, int): 1, default: 0));
static_assert(_Generic(&wcstol, long (*)(const wchar_t *, wchar_t **, int): 1, default: 0));
static_assert(_Generic(&wcstoll, long long (*)(const wchar_t *, wchar_t **, int): 1, default: 0));
static_assert(_Generic(&wcstoul, unsigned long (*)(const wchar_t *, wchar_t **, int): 1, default: 0));
static_assert(_Generic(&wcstoull, unsigned long long (*)(const wchar_t *, wchar_t **, int): 1, default: 0));
static_assert(_Generic(&wcstoimax, intmax_t (*)(const wchar_t *, wchar_t **, int): 1, default: 0));
static_assert(_Generic(&wcstoumax, uintmax_t (*)(const wchar_t *, wchar_t **, int): 1, default: 0));

static int failures;

/* One result: the value, where parsing stopped, and errno. So that the output
 * does not depend on the widths of long and long long, values within 2^29 of
 * a type's limits print as MIN+k or MAX-k, the unsigned 2^(W-1) as HALF, and
 * any other value of 2^29 or more as "other". */
typedef struct {
  char value[48];
  size_t stop;
  int error;
} result;

#define NEAR ((intmax_t)1 << 29)
static void show_signed(result *r, intmax_t value, intmax_t min, intmax_t max) {
  if (value == min) snprintf(r->value, sizeof r->value, "MIN");
  else if (value == max) snprintf(r->value, sizeof r->value, "MAX");
  else if (value < 0 && value - min < NEAR) snprintf(r->value, sizeof r->value, "MIN+%jd", value - min);
  else if (value > 0 && max - value < NEAR) snprintf(r->value, sizeof r->value, "MAX-%jd", max - value);
  else if (value > -NEAR && value < NEAR) snprintf(r->value, sizeof r->value, "%jd", value);
  else snprintf(r->value, sizeof r->value, "other");
}
static void show_unsigned(result *r, uintmax_t value, uintmax_t max) {
  if (value == max) snprintf(r->value, sizeof r->value, "MAX");
  else if (max - value < (uintmax_t)NEAR) snprintf(r->value, sizeof r->value, "MAX-%ju", max - value);
  else if (value == max / 2 + 1) snprintf(r->value, sizeof r->value, "HALF");
  else if (value == max / 2 + 2) snprintf(r->value, sizeof r->value, "HALF+1");
  else if (value < (uintmax_t)NEAR) snprintf(r->value, sizeof r->value, "%ju", value);
  else snprintf(r->value, sizeof r->value, "other");
}

#define CALL_SIGNED(r, function, text, base, min, max)       \
  do {                                                       \
    errno = 0;                                               \
    CHAR_TYPE *end = nullptr;                                \
    show_signed(&(r), function(text, &end, base), min, max); \
    (r).stop = (size_t)(end - (text));                       \
    (r).error = errno;                                       \
  } while (0)
#define CALL_UNSIGNED(r, function, text, base, max)       \
  do {                                                    \
    errno = 0;                                            \
    CHAR_TYPE *end = nullptr;                             \
    show_unsigned(&(r), function(text, &end, base), max); \
    (r).stop = (size_t)(end - (text));                    \
    (r).error = errno;                                    \
  } while (0)

/* The six functions of each family, in this order, and their types' widths. */
static const char *const names[6] = {"l", "ll", "imax", "ul", "ull", "umax"};
static const int widths[6] = {
    (int)(sizeof(long) * CHAR_BIT),          (int)(sizeof(long long) * CHAR_BIT),
    (int)(sizeof(intmax_t) * CHAR_BIT),      (int)(sizeof(unsigned long) * CHAR_BIT),
    (int)(sizeof(unsigned long long) * CHAR_BIT), (int)(sizeof(uintmax_t) * CHAR_BIT),
};

#define CHAR_TYPE char
static void narrow(int function, result *r, const char *text, int base) {
  switch (function) {
  case 0: CALL_SIGNED(*r, strtol, text, base, LONG_MIN, LONG_MAX); break;
  case 1: CALL_SIGNED(*r, strtoll, text, base, LLONG_MIN, LLONG_MAX); break;
  case 2: CALL_SIGNED(*r, strtoimax, text, base, INTMAX_MIN, INTMAX_MAX); break;
  case 3: CALL_UNSIGNED(*r, strtoul, text, base, ULONG_MAX); break;
  case 4: CALL_UNSIGNED(*r, strtoull, text, base, ULLONG_MAX); break;
  default: CALL_UNSIGNED(*r, strtoumax, text, base, UINTMAX_MAX); break;
  }
}
#undef CHAR_TYPE
#define CHAR_TYPE wchar_t
static void wide(int function, result *r, const wchar_t *text, int base) {
  switch (function) {
  case 0: CALL_SIGNED(*r, wcstol, text, base, LONG_MIN, LONG_MAX); break;
  case 1: CALL_SIGNED(*r, wcstoll, text, base, LLONG_MIN, LLONG_MAX); break;
  case 2: CALL_SIGNED(*r, wcstoimax, text, base, INTMAX_MIN, INTMAX_MAX); break;
  case 3: CALL_UNSIGNED(*r, wcstoul, text, base, ULONG_MAX); break;
  case 4: CALL_UNSIGNED(*r, wcstoull, text, base, ULLONG_MAX); break;
  default: CALL_UNSIGNED(*r, wcstoumax, text, base, UINTMAX_MAX); break;
  }
}

/* Calls one narrow function, checks that its wide twin agrees, and returns
 * the narrow result. */
static result call(int function, const char *text, int base) {
  result n, w;
  wchar_t wtext[256];
  size_t length = strlen(text);
  for (size_t i = 0; i <= length; i++) wtext[i] = (unsigned char)text[i];
  narrow(function, &n, text, base);
  wide(function, &w, wtext, base);
  if (strcmp(n.value, w.value) != 0 || n.stop != w.stop || n.error != w.error) {
    printf("  FAIL \"%s\" base %d: wide %s gives %s, stop %zu, errno %d\n", text, base,
           names[function], w.value, w.stop, w.error);
    failures++;
  }
  return n;
}

static const char *error_name(int error) {
  return error == 0 ? "" : error == ERANGE ? " ERANGE" : error == EINVAL ? " EINVAL" : " errno";
}

/* One line per input: the six results, with where parsing stopped and errno
 * shown once when the six agree. */
static void check(const char *label, const char *text, int base) {
  result r[6];
  for (int i = 0; i < 6; i++) r[i] = call(i, text, base);
  printf("%-14s base %2d:", label, base);
  for (int i = 0; i < 6; i++) {
    printf(" %s %s", names[i], r[i].value);
    if (r[i].stop != r[0].stop || r[i].error != r[0].error)
      printf(" (stop %zu%s)", r[i].stop, error_name(r[i].error));
  }
  printf(" | stop %zu%s\n", r[0].stop, error_name(r[0].error));
}
#define CHECK(text, base) check("\"" text "\"", text, base)

/* Inputs built from each type's own width W, one line per function. */
static void at_limits(const char *label, const char *sign, int digits_minus_width, char digit) {
  printf("%-24s:", label);
  for (int i = 0; i < 6; i++) {
    char text[200];
    int digits = widths[i] + digits_minus_width;
    int length = snprintf(text, sizeof text, "%s0b1", sign);
    for (int d = 1; d < digits; d++) text[length++] = digit;
    text[length] = '\0';
    result r = call(i, text, 0);
    printf(" %s %s%s%s", names[i], r.value, error_name(r.error),
           r.stop == (size_t)length ? "" : " (not all read)");
  }
  printf("\n");
}

int main(void) {
  /* The C23 forms, for base 0 and base 2. */
  CHECK("0b101", 0);
  CHECK("0B11", 0);
  CHECK("0b101", 2);
  CHECK("0B101", 2);
  CHECK("101", 2);
  CHECK("-0b11", 0);
  CHECK("+0b11", 2);
  check("\" \\t\\n\\v\\f\\r0b1\"", " \t\n\v\f\r0b1", 0);
  CHECK("0b0", 0);
  CHECK("0b000", 2);
  CHECK("0b1012", 0);
  CHECK("0b10 1", 0);
  CHECK("0b11x", 2);
  /* Not the C23 form: the subject sequence is the leading 0, or nothing. */
  CHECK("0b", 0);
  CHECK("0b", 2);
  CHECK("0b2", 0);
  CHECK("0b2", 2);
  CHECK("-0b", 0);
  CHECK("0b-1", 0);
  CHECK("0b 1", 0);
  CHECK("b101", 0);
  CHECK("00b1", 0);
  CHECK("- 0b1", 0);
  CHECK("", 0);
  /* Other bases and prefixes keep their meaning. */
  CHECK("0b101", 16);
  CHECK("0B1", 12);
  CHECK("0b101", 10);
  CHECK("0x1F", 0);
  CHECK("017", 0);
  CHECK("19", 0);
  CHECK("-1", 0);
  CHECK("2", 2);
  /* Limits, for a type of width W: 2^(W-1) is a signed type's MAX + 1 and
   * -2^(W-1) its MIN; 2^W - 1 is an unsigned type's MAX. Every digit is read,
   * even past an overflow. */
  at_limits("0b1<W-1 zeros>", "", 0, '0');
  at_limits("-0b1<W-1 zeros>", "-", 0, '0');
  at_limits("-0b1<W zeros>", "-", 1, '0');
  at_limits("0b<W-1 ones>", "", -1, '1');
  at_limits("-0b<W-1 ones>", "-", -1, '1');
  at_limits("0b<W ones>", "", 0, '1');
  at_limits("-0b<W ones>", "-", 0, '1');
  at_limits("0b<W+1 ones>", "", 1, '1');
  at_limits("0b<W+40 ones>", "", 40, '1');
  at_limits("-0b<W+40 ones>", "-", 40, '1');

  /* A null end pointer is allowed, and errno is left alone on success. */
  errno = 12345;
  long value = strtol("0b111", nullptr, 0);
  printf("null end: %ld, errno kept %d\n", value, errno == 12345);
  errno = 12345;
  value = wcstol(L"-0b111", nullptr, 2);
  printf("null end (wide): %ld, errno kept %d\n", value, errno == 12345);
  /* The end pointer keeps the type of the input, without its const. */
  const char *text = "0b1z";
  char *end;
  (void)strtoull(text, &end, 0);
  printf("end points to '%c'\n", *end);
  printf("%d differences between the narrow and wide functions\n", failures);
  return 0;
}
