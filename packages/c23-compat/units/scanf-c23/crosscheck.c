/* Cross-check for unit "scanf-c23": b, i with 0b, wN and wfN read the same
 * values, counts and return values as another C library's sscanf and swscanf
 * (glibc 2.39 has all of them in C23 mode), on 3000 random inputs: optional
 * white space and sign, 0b, 0B, 0x or no prefix, up to 70 digits, and a tail.
 *
 * Left out, where C23 leaves the result undefined or the two libraries
 * deliberately differ: values out of the destination type's range (shown as
 * "range"; glibc saturates them, musl keeps their low bits), and "0b" or "0x"
 * followed by no digit of its base, or cut there by the field width, which
 * glibc reads as 0 and musl (and so this unit) treats as a matching failure.
 * wf16 and wf32 get only non-negative values of at most 15 binary digits,
 * since glibc's fastest types are 64 bits wide on x86-64.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <inttypes.h>
#include <stdint.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

#pragma GCC diagnostic ignored "-Wformat"
#pragma GCC diagnostic ignored "-Wformat-nonliteral"

static uint64_t state = 0x9E3779B97F4A7C15u;
static uint64_t next(void) {
  state = state * 6364136223846793005u + 1442695040888963407u;
  return state >> 11;
}

/* Whether the integer at the start of `input` (within `width` characters, if
 * any) fits the destination: [min, max] for a signed conversion, a magnitude
 * of at most max for an unsigned one. */
static bool fits(const char *input, int width, int base, bool is_signed, intmax_t min, uintmax_t max) {
  char text[128];
  while (*input == ' ') input++; /* white space does not count against the width */
  snprintf(text, sizeof text, "%.*s", width > 0 ? width : 127, input);
  /* Only ERANGE counts: with no digits at all, musl sets EINVAL and glibc does
   * not, and the conversion fails anyway. */
  errno = 0;
  if (is_signed) {
    intmax_t value = strtoimax(text, nullptr, base);
    return errno != ERANGE && value >= min && value <= (intmax_t)max;
  }
  bool negative = text[0] == '-';
  uintmax_t value = strtoumax(text, nullptr, base);
  if (errno == ERANGE) return false;
  return (negative ? -value : value) <= max;
}

/* One conversion: reads `input` with "%<width><conversion>%n" through sscanf
 * and swscanf, and prints the result, the value as intmax_t and the count. */
#define READ(conversion, type, base, is_signed, min, max, input, width)                  \
  do {                                                                                   \
    if (!fits(input, width, base, is_signed, min, max)) {                                \
      printf(" %s:range", conversion);                                                   \
      break;                                                                             \
    }                                                                                    \
    char format[32];                                                                     \
    wchar_t wformat[32], winput[128];                                                    \
    if ((width) > 0) snprintf(format, sizeof format, "%%%d%s%%n", width, conversion);    \
    else snprintf(format, sizeof format, "%%%s%%n", conversion);                         \
    for (size_t k = 0; k <= strlen(format); k++) wformat[k] = (unsigned char)format[k];  \
    for (size_t k = 0; k <= strlen(input); k++) winput[k] = (unsigned char)(input)[k];   \
    type value = 0, wvalue = 0;                                                          \
    int n = -1, wn = -1;                                                                 \
    int r = sscanf(input, format, &value, &n);                                           \
    int wr = swscanf(winput, wformat, &wvalue, &wn);                                     \
    printf(" %s:%d/%jd/%d", conversion, r, (intmax_t)value, n);                          \
    if (wr != r || wvalue != value || wn != n) printf("(wide %d/%jd/%d)", wr, (intmax_t)wvalue, wn); \
  } while (0)

int main(void) {
  for (int line = 0; line < 3000; line++) {
    char input[128];
    int length = 0;
    uint64_t shape = next();
    if (shape & 1) input[length++] = ' ';
    if (shape & 2) input[length++] = (shape & 4) ? '-' : '+';
    int prefix_end = -1;
    if (shape & 8) {
      input[length++] = '0';
      input[length++] = "bBxb"[(shape >> 4) & 3];
      prefix_end = length;
    }
    int digits = 1 + (int)((shape >> 6) % 70);
    if (line % 3 == 0) digits = 1 + digits % 15;
    bool hex_prefix = prefix_end > 0 && (input[prefix_end - 1] == 'x');
    for (int d = 0; d < digits; d++) {
      uint64_t pick = next();
      input[length++] = hex_prefix && pick % 3 == 0 ? "0123456789abcdefABCDEF"[pick / 3 % 22]
                                                    : (char)('0' + pick % 2);
    }
    input[length] = '\0';
    if ((shape >> 13) & 1) strcat(input, (shape >> 14) & 1 ? "2xyz" : " 101");
    int width = (shape >> 15) % 3 == 0 ? (int)((shape >> 17) % 40) + 1 : 0;
    /* Left out: the width (which leading white space does not count against)
     * cuts just after the prefix. */
    if (prefix_end > 0 && width == prefix_end - (int)(shape & 1)) width++;
    bool small = digits <= 15 && !hex_prefix && !(shape & 2 && shape & 4);
    printf("\"%s\" %d:", input, width);
    READ("b", unsigned int, 2, false, 0, UINT_MAX, input, width);
    READ("i", int, 0, true, INT_MIN, INT_MAX, input, width);
    READ("hhb", unsigned char, 2, false, 0, UCHAR_MAX, input, width);
    READ("hb", unsigned short, 2, false, 0, USHRT_MAX, input, width);
    READ("llb", unsigned long long, 2, false, 0, ULLONG_MAX, input, width);
    READ("jb", uintmax_t, 2, false, 0, UINTMAX_MAX, input, width);
    READ("lli", long long, 0, true, LLONG_MIN, LLONG_MAX, input, width);
    READ("w8d", int8_t, 10, true, INT8_MIN, INT8_MAX, input, width);
    READ("w16i", int16_t, 0, true, INT16_MIN, INT16_MAX, input, width);
    READ("w32b", uint32_t, 2, false, 0, UINT32_MAX, input, width);
    READ("w64i", int64_t, 0, true, INT64_MIN, INT64_MAX, input, width);
    READ("w64b", uint64_t, 2, false, 0, UINT64_MAX, input, width);
    READ("w8u", uint8_t, 10, false, 0, UINT8_MAX, input, width);
    READ("w16x", uint16_t, 16, false, 0, UINT16_MAX, input, width);
    READ("w32o", uint32_t, 8, false, 0, UINT32_MAX, input, width);
    READ("wf8b", uint_fast8_t, 2, false, 0, UINT8_MAX, input, width);
    READ("wf64i", int_fast64_t, 0, true, INT64_MIN, INT64_MAX, input, width);
    if (small) {
      READ("wf16b", uint_fast16_t, 2, false, 0, UINT16_MAX, input, width);
      READ("wf32i", int_fast32_t, 0, true, 0, INT16_MAX, input, width);
    }
    printf("\n");
  }
  return 0;
}
