/* Inputs without the C23 0b prefix read exactly as before: this program must
 * print the same with and without the overlay, which `pnpm check` verifies.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>

int main(void) {
  static const char *const inputs[] = {
      "0",     "12",   "-12",  "+7",   "  42x", "0x1f",   "0X1F", "017",  "08",  "0b",
      "0b2",   "0bz",  "1b1",  "b1",   "z",     "-",      "",     "0x",   "10101", "-0",
      "99999999999999999999999", "-99999999999999999999999", "zz", "7fffffff", "11111111111111111111111111111111111",
  };
  static const int bases[] = {0, 2, 8, 10, 16, 36};
  for (size_t i = 0; i < sizeof inputs / sizeof inputs[0]; i++) {
    wchar_t wide[64];
    size_t n = 0;
    for (; inputs[i][n] != '\0'; n++) wide[n] = (unsigned char)inputs[i][n];
    wide[n] = L'\0';
    for (size_t b = 0; b < sizeof bases / sizeof bases[0]; b++) {
      char *end;
      wchar_t *wend;
      errno = 0;
      long l = strtol(inputs[i], &end, bases[b]);
      printf("\"%s\" %d: %ld %td %d", inputs[i], bases[b], l, end - inputs[i], errno);
      errno = 0;
      printf(" %lld", strtoll(inputs[i], &end, bases[b]));
      printf(" %lu", strtoul(inputs[i], &end, bases[b]));
      printf(" %llu", strtoull(inputs[i], &end, bases[b]));
      printf(" %jd", strtoimax(inputs[i], &end, bases[b]));
      printf(" %ju %d", strtoumax(inputs[i], &end, bases[b]), errno);
      errno = 0;
      printf(" | %ld", wcstol(wide, &wend, bases[b]));
      printf(" %lld", wcstoll(wide, &wend, bases[b]));
      printf(" %lu", wcstoul(wide, &wend, bases[b]));
      printf(" %llu", wcstoull(wide, &wend, bases[b]));
      printf(" %jd", wcstoimax(wide, &wend, bases[b]));
      printf(" %ju %td %d\n", wcstoumax(wide, &wend, bases[b]), wend - wide, errno);
    }
  }
  return 0;
}
