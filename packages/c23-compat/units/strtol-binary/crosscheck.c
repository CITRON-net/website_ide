/* Cross-check for unit "strtol-binary": the cases of test.c, then 10000
 * random inputs made of white space, signs, 0, 1, b, B, x and 2, give the same
 * values, end positions and errno as another C library's twelve functions
 * (glibc 2.38 and later read 0b in C23 mode). Random inputs have at most 29
 * digits, so that their values print the same with 32-bit and 64-bit long.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <stdint.h>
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

/* POSIX allows EINVAL when no conversion is performed: musl sets it, glibc
 * does not, so it is left out of the comparison. */
static const char *error_name(int error) {
  return error == 0 || error == EINVAL ? "" : error == ERANGE ? " ERANGE" : " errno";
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
  /* Random inputs, mostly shaped like the C23 form. */
  static const char pieces[] = " \t+-01bBx2";
  uint64_t state = 0x243F6A8885A308D3u;
  for (int n = 0; n < 10000; n++) {
    char random[40];
    int length = 0;
    state = state * 6364136223846793005u + 1442695040888963407u;
    uint64_t bits = state;
    if (bits & 1) random[length++] = ' ';
    if (bits & 2) random[length++] = (bits & 4) ? '-' : '+';
    bool prefixed = bits & 8;
    if (prefixed) {
      random[length++] = '0';
      random[length++] = (bits & 16) ? 'b' : 'B';
    }
    bits >>= 5;
    int digits = (int)(bits % 30);
    bits >>= 5;
    for (int d = 0; d < digits && length < 33; d++) {
      state = state * 6364136223846793005u + 1442695040888963407u;
      uint64_t pick = state >> 33;
      random[length++] = pick % 8 != 0 ? (char)('0' + pick % 2) : pieces[pick / 8 % (sizeof pieces - 1)];
    }
    random[length] = '\0';
    static const int bases[] = {0, 2, 0, 2, 10, 16};
    int base = bases[bits % 6];
    /* At most 29 binary digits, or 7 characters when the digits are read in
     * another base. */
    if ((base > 2 || (base == 0 && !prefixed)) && length > 7) random[7] = '\0';
    /* The input, quoted, with its tabs shown as \t. */
    char label[2 * sizeof random + 2];
    int at = 0;
    label[at++] = '"';
    for (int i = 0; random[i] != '\0'; i++) {
      if (random[i] == '\t') {
        label[at++] = '\\';
        label[at++] = 't';
      } else {
        label[at++] = random[i];
      }
    }
    label[at++] = '"';
    label[at] = '\0';
    check(label, random, base);
  }
  printf("%d differences between the narrow and wide functions\n", failures);
  return 0;
}
