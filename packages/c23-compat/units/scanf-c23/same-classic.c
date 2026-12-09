/* Formats without b, i, wN or wfN read exactly as before: this program must
 * print the same with and without the overlay, which `pnpm check` verifies.
 * It covers sscanf, fscanf on a memory stream, swscanf, the v forms, scansets,
 * %n, numbered arguments, input and matching failures, and invalid formats.
 * SPDX-License-Identifier: MIT-0 */
#define _POSIX_C_SOURCE 200809L
#include <stdarg.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

#pragma GCC diagnostic ignored "-Wformat"
#pragma GCC diagnostic ignored "-Wformat-nonliteral"
#pragma GCC diagnostic ignored "-Wformat-extra-args"

static int through_v(const char *s, const char *format, ...) {
  va_list ap;
  va_start(ap, format);
  int result = vsscanf(s, format, ap);
  va_end(ap);
  return result;
}

int main(void) {
  static const char *const inputs[] = {"12 0x1f 017 -5", " 0b101 7", "abc", "", "  ", "0x", "+", "1e3 4.5",
                                       "word[x] 99", "18446744073709551616 -1"};
  static const char *const formats[] = {"%d %x %o %u", "%d%n %s", "%3c%n", "%[a-z]%n", "%f %lf",
                                        "%2$d %1$d", "%*d %d", "%hhd %hd %lld", "%y", "%Lb"};
  for (size_t i = 0; i < sizeof inputs / sizeof inputs[0]; i++) {
    for (size_t j = 0; j < sizeof formats / sizeof formats[0]; j++) {
      char a[16] = "", b[16] = "";
      long long x[4] = {0, 0, 0, 0};
      int r = sscanf(inputs[i], formats[j], &x[0], &x[1], &x[2], &x[3]);
      memcpy(a, x, 8);
      int s = through_v(inputs[i], formats[j], b, b + 4, b + 8, b + 12);
      printf("\"%s\" \"%s\": %d %lld %lld %lld %lld | %d\n", inputs[i], formats[j], r, x[0], x[1], x[2], x[3], s);
      (void)a;
    }
  }
  char text[] = "  42 word 0x10 end";
  FILE *f = fmemopen(text, strlen(text), "r");
  int number = 0, n = 0;
  unsigned hex = 0;
  char word[16];
  int r = fscanf(f, "%d %s%n %x", &number, word, &n, &hex);
  printf("fscanf: %d %d %s %d %u\n", r, number, word, n, hex);
  r = fscanf(f, "%s", word);
  printf("fscanf: %d %s\n", r, word);
  r = fscanf(f, "%d", &number);
  printf("fscanf at end: %d\n", r);
  fclose(f);
  wchar_t wide[16];
  r = swscanf(L" 12 wide", L"%d %ls", &number, wide);
  printf("swscanf: %d %d %ls\n", r, number, wide);
  r = scanf("%d", &number);
  printf("scanf, empty input: %d\n", r);
  return 0;
}
