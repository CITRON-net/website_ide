/* Test for unit "stdbit": every function against a bit-by-bit reference.
 * SPDX-License-Identifier: MIT-0 */
#include <limits.h>
#include <stdbit.h>
#include <stdio.h>

static unsigned long failures;

static void expect(bool ok, const char *what, unsigned long long value) {
  if (!ok && failures++ < 20) printf("FAIL %s(%llu)\n", what, value);
}

/* Reference: bit `index` counted from the least significant bit. */
static bool bit(unsigned long long value, unsigned index) { return (value >> index) & 1u; }

static unsigned ref_leading(unsigned long long value, unsigned width, bool one) {
  unsigned n = 0;
  while (n < width && bit(value, width - 1 - n) == one) n++;
  return n;
}
static unsigned ref_trailing(unsigned long long value, unsigned width, bool one) {
  unsigned n = 0;
  while (n < width && bit(value, n) == one) n++;
  return n;
}
static unsigned ref_count(unsigned long long value, unsigned width, bool one) {
  unsigned n = 0;
  for (unsigned i = 0; i < width; i++) n += bit(value, i) == one;
  return n;
}
static unsigned long long ref_floor(unsigned long long value, unsigned width) {
  for (unsigned i = width; i-- > 0;) {
    if (bit(value, i)) return 1ull << i;
  }
  return 0;
}
static unsigned long long ref_ceil(unsigned long long value, unsigned width) {
  for (unsigned i = 0; i < width; i++) {
    if ((1ull << i) >= value) return 1ull << i;
  }
  return 0;
}

#define CHECK_TYPE(suffix, type, width, value)                                                       \
  do {                                                                                               \
    type v = (type)(value);                                                                          \
    unsigned w = (width);                                                                            \
    unsigned lz = ref_leading(v, w, false), lo = ref_leading(v, w, true);                            \
    unsigned tz = ref_trailing(v, w, false), to = ref_trailing(v, w, true);                          \
    expect(stdc_leading_zeros_##suffix(v) == lz, "stdc_leading_zeros_" #suffix, v);                 \
    expect(stdc_leading_ones_##suffix(v) == lo, "stdc_leading_ones_" #suffix, v);                   \
    expect(stdc_trailing_zeros_##suffix(v) == tz, "stdc_trailing_zeros_" #suffix, v);               \
    expect(stdc_trailing_ones_##suffix(v) == to, "stdc_trailing_ones_" #suffix, v);                 \
    expect(stdc_first_leading_zero_##suffix(v) == (lo == w ? 0 : lo + 1),                            \
           "stdc_first_leading_zero_" #suffix, v);                                                   \
    expect(stdc_first_leading_one_##suffix(v) == (lz == w ? 0 : lz + 1),                             \
           "stdc_first_leading_one_" #suffix, v);                                                    \
    expect(stdc_first_trailing_zero_##suffix(v) == (to == w ? 0 : to + 1),                           \
           "stdc_first_trailing_zero_" #suffix, v);                                                  \
    expect(stdc_first_trailing_one_##suffix(v) == (tz == w ? 0 : tz + 1),                            \
           "stdc_first_trailing_one_" #suffix, v);                                                   \
    expect(stdc_count_zeros_##suffix(v) == ref_count(v, w, false), "stdc_count_zeros_" #suffix, v);  \
    expect(stdc_count_ones_##suffix(v) == ref_count(v, w, true), "stdc_count_ones_" #suffix, v);     \
    expect(stdc_has_single_bit_##suffix(v) == (ref_count(v, w, true) == 1),                          \
           "stdc_has_single_bit_" #suffix, v);                                                       \
    expect(stdc_bit_width_##suffix(v) == w - lz, "stdc_bit_width_" #suffix, v);                      \
    expect(stdc_bit_floor_##suffix(v) == ref_floor(v, w), "stdc_bit_floor_" #suffix, v);             \
    expect(stdc_bit_ceil_##suffix(v) == (v == 0 ? 1 : ref_ceil(v, w)), "stdc_bit_ceil_" #suffix, v); \
    /* The generic forms must agree with the typed ones. */                                          \
    expect(stdc_leading_zeros(v) == lz && stdc_trailing_ones(v) == to &&                             \
               stdc_first_leading_one(v) == stdc_first_leading_one_##suffix(v) &&                    \
               stdc_count_ones(v) == stdc_count_ones_##suffix(v) &&                                  \
               stdc_bit_floor(v) == stdc_bit_floor_##suffix(v) &&                                    \
               stdc_bit_ceil(v) == stdc_bit_ceil_##suffix(v),                                        \
           "generic " #type, v);                                                                     \
    checked++;                                                                                       \
  } while (0)

/* Values with interesting bit patterns for wide types: all single bits, all
 * runs of ones from either end, and a pseudo-random sample. */
static unsigned long long sample(unsigned index) {
  if (index < 64) return 1ull << index;
  if (index < 128) return (1ull << (index - 64)) - 1;
  if (index < 192) return ~((1ull << (index - 128)) - 1);
  unsigned long long x = 0x9E3779B97F4A7C15ull * (index - 191);
  return x ^ (x >> 29);
}

int main(void) {
  unsigned long checked = 0;
  for (unsigned n = 0; n <= UCHAR_MAX; n++) CHECK_TYPE(uc, unsigned char, UCHAR_WIDTH, n);
  for (unsigned n = 0; n <= USHRT_MAX; n++) CHECK_TYPE(us, unsigned short, USHRT_WIDTH, n);
  for (unsigned i = 0; i < 4096; i++) {
    CHECK_TYPE(ui, unsigned int, UINT_WIDTH, sample(i));
    CHECK_TYPE(ul, unsigned long, ULONG_WIDTH, sample(i));
    CHECK_TYPE(ull, unsigned long long, ULLONG_WIDTH, sample(i));
  }
  printf("typed and generic functions: %lu values, %lu failures\n", checked, failures);

  /* Examples to read: 0b0001'0110 = 22. */
  unsigned char c = 0b0001'0110;
  printf("22: leading zeros %u, trailing zeros %u, ones %u, width %u, floor %u, ceil %u\n",
         stdc_leading_zeros(c), stdc_trailing_zeros(c), stdc_count_ones(c), stdc_bit_width(c),
         (unsigned)stdc_bit_floor(c), (unsigned)stdc_bit_ceil(c));
  printf("first leading one %u, first trailing one %u, first trailing zero %u\n",
         stdc_first_leading_one(c), stdc_first_trailing_one(c), stdc_first_trailing_zero(c));
  printf("ceil of 200 as unsigned char: %u (does not fit)\n", (unsigned)stdc_bit_ceil((unsigned char)200));
  printf("ceil of 200 as unsigned int: %u\n", stdc_bit_ceil(200u));
  printf("has single bit: 64 %d, 65 %d, 0 %d\n", stdc_has_single_bit(64u), stdc_has_single_bit(65u),
         stdc_has_single_bit(0u));

  /* stdc_bit_floor and stdc_bit_ceil return the argument's type. */
  static_assert(_Generic(stdc_bit_floor((unsigned char)5), unsigned char: 1, default: 0));
  static_assert(_Generic(stdc_bit_ceil(5ull), unsigned long long: 1, default: 0));
  static_assert(_Generic(stdc_leading_zeros(5ull), unsigned int: 1, default: 0));

  /* unsigned _BitInt of a standard width is accepted and keeps its type. */
  unsigned _BitInt(16) b = 0x0300uwb;
  static_assert(_Generic(stdc_bit_floor(b), unsigned _BitInt(16): 1, default: 0));
  printf("unsigned _BitInt(16) 0x0300: leading zeros %u, floor 0x%x, ceil 0x%x\n", stdc_leading_zeros(b),
         (unsigned)stdc_bit_floor(b), (unsigned)stdc_bit_ceil(b));

  /* The generic argument is evaluated once. */
  unsigned counter = 6;
  unsigned ones = stdc_count_ones(counter++);
  printf("count_ones(6) = %u, counter after the call = %u\n", ones, counter);

  printf("__STDC_VERSION_STDBIT_H__ = %ld\n", (long)__STDC_VERSION_STDBIT_H__);
  printf("native byte order is little endian: %d\n", __STDC_ENDIAN_NATIVE__ == __STDC_ENDIAN_LITTLE__);
  static_assert(__STDC_ENDIAN_LITTLE__ != __STDC_ENDIAN_BIG__);

  /* <stdbit.h> makes uint32_t and size_t available. */
  uint32_t u32 = 1;
  size_t size = sizeof u32;
  printf("uint32_t and size_t available: %zu\n", size);
  return failures == 0 ? 0 : 1;
}
