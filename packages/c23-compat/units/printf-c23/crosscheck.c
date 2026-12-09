/* Cross-check for unit "printf-c23": the b and B conversions and the wN and
 * wfN length modifiers print the same as another C library's (glibc 2.39 has
 * all of them), through snprintf and swprintf.
 *
 * For each conversion and value, every combination of the five flags, five
 * widths and seven precisions is printed; each line shows a hash of those 1120
 * outputs and return values, so that a difference names the conversion and
 * value. A few readable lines cover numbered arguments, '*' and %n.
 *
 * Values for wf16 and wf32 are non-negative and fit 16 bits: glibc's fastest
 * types are 64 bits wide on x86-64, where WebAssembly's are 16 and 32 bits.
 * SPDX-License-Identifier: MIT-0 */
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>

#pragma GCC diagnostic ignored "-Wformat"
#pragma GCC diagnostic ignored "-Wformat-nonliteral"

static uint64_t hash = 14695981039346656037u;
static void mix(const void *bytes, size_t n) {
  for (size_t i = 0; i < n; i++) hash = (hash ^ ((const unsigned char *)bytes)[i]) * 1099511628211u;
}

static const char *const widths[] = {"", "1", "9", "40", "*"};
static const char *const precisions[] = {"", ".", ".0", ".1", ".7", ".40", ".*"};

/* Prints one line for `length` and `conversion` with one value; `call`
 * passes the value with its type. */
#define LINE(length, conversion, type, value)                                                      \
  do {                                                                                             \
    hash = 14695981039346656037u;                                                                  \
    for (int f = 0; f < 32; f++) {                                                                 \
      for (size_t w = 0; w < sizeof widths / sizeof widths[0]; w++) {                              \
        for (size_t p = 0; p < sizeof precisions / sizeof precisions[0]; p++) {                    \
          char format[48], flags[8], *o = flags, out[160];                                         \
          wchar_t wformat[48], wout[160];                                                          \
          for (int i = 0; i < 5; i++)                                                              \
            if (f & (1 << i)) *o++ = "-+ #0"[i];                                                   \
          *o = '\0';                                                                               \
          snprintf(format, sizeof format, "%%%s%s%s%s%c", flags, widths[w], precisions[p], length, \
                   conversion);                                                                    \
          for (size_t i = 0; i <= strlen(format); i++) wformat[i] = (unsigned char)format[i];      \
          int n, m;                                                                                \
          if (w == 4 && p == 6) {                                                                  \
            n = snprintf(out, sizeof out, format, -12, 3, (type)(value));                         \
            m = swprintf(wout, 160, wformat, -12, 3, (type)(value));                               \
          } else if (w == 4 || p == 6) {                                                           \
            n = snprintf(out, sizeof out, format, w == 4 ? 12 : -3, (type)(value));                \
            m = swprintf(wout, 160, wformat, w == 4 ? 12 : -3, (type)(value));                     \
          } else {                                                                                 \
            n = snprintf(out, sizeof out, format, (type)(value));                                  \
            m = swprintf(wout, 160, wformat, (type)(value));                                       \
          }                                                                                        \
          mix(&n, sizeof n);                                                                       \
          mix(out, strlen(out));                                                                   \
          mix(&m, sizeof m);                                                                       \
          for (size_t i = 0; wout[i] != 0; i++) {                                                  \
            char c = (char)wout[i];                                                                \
            mix(&c, 1);                                                                            \
          }                                                                                        \
        }                                                                                          \
      }                                                                                            \
    }                                                                                              \
    char sample[64];                                                                               \
    snprintf(sample, sizeof sample, "%%#12" length "%c", conversion);                              \
    char shown[96];                                                                                \
    snprintf(shown, sizeof shown, sample, (type)(value));                                          \
    printf("%-5s%c %-22s %016" PRIx64 " \"%s\"\n", length, conversion, #value, hash, shown);       \
  } while (0)

int main(void) {
  static const char conversions[] = "bBdiouxX";
  for (const char *c = conversions; *c != '\0'; c++) {
    bool binary = *c == 'b' || *c == 'B';
    if (binary) {
      LINE("", *c, unsigned int, 0u);
      LINE("", *c, unsigned int, 5u);
      LINE("", *c, unsigned int, 0xFFFFFFFFu);
      LINE("hh", *c, unsigned int, 0x1A5u);
      LINE("h", *c, unsigned int, 0x1A5A5u);
      LINE("ll", *c, unsigned long long, 0x8000000000000001u);
      LINE("j", *c, uintmax_t, UINTMAX_MAX);
      LINE("z", *c, size_t, 1234u);
    }
    LINE("w8", *c, int, 0);
    LINE("w8", *c, int, -1);
    LINE("w8", *c, int, 300);
    LINE("w8", *c, int, -128);
    LINE("w16", *c, int, 70000);
    LINE("w16", *c, int, -32768);
    LINE("w16", *c, int, 12345);
    LINE("w32", *c, int32_t, INT32_MIN);
    LINE("w32", *c, int32_t, -2);
    LINE("w32", *c, uint32_t, 0xDEADBEEFu);
    LINE("w64", *c, int64_t, INT64_MIN);
    LINE("w64", *c, uint64_t, UINT64_MAX);
    LINE("w64", *c, int64_t, 0x123456789ABCDEF);
    LINE("wf8", *c, int_fast8_t, -77);
    LINE("wf8", *c, int_fast8_t, 99);
    LINE("wf16", *c, int_fast16_t, 0);
    LINE("wf16", *c, int_fast16_t, 32767);
    LINE("wf32", *c, int_fast32_t, 12345);
    LINE("wf64", *c, int_fast64_t, INT64_MIN);
    LINE("wf64", *c, uint_fast64_t, 0xF0F0F0F0F0F0F0F0u);
  }

  char out[128];
  int n = snprintf(out, sizeof out, "%3$#*1$.*2$b|%4$w16d|%1$d", 14, 6, 37u, -9);
  printf("numbered: %d \"%s\"\n", n, out);
  int count8 = 0;
  int8_t n8 = 0;
  int64_t n64 = 0;
  int_fast16_t f16 = 0;
  n = snprintf(out, sizeof out, "%b%w8n|%#B%w64n|%wf16n%n", 3u, &n8, 6u, &n64, &f16, &count8);
  printf("%%n: %d \"%s\" %d %lld %lld %d\n", n, out, n8, (long long)n64, (long long)f16, count8);
  n = snprintf(out, 6, "%#b", 1023u);
  printf("truncated: %d \"%s\"\n", n, out);
  printf("PRIb: %s %s %s\n", PRIb8, PRIB16, PRIb32);
  return 0;
}
