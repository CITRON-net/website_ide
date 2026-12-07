/* <stdbit.h> functions for the five standard unsigned integer types.
 * Part of Klisson's C23 compatibility module, unit "stdbit".
 *
 * SPDX-License-Identifier: MIT-0 */
#include <limits.h>
#include <stdbit.h>

#if !__has_builtin(__builtin_clzg) || !__has_builtin(__builtin_ctzg) || !__has_builtin(__builtin_popcountg)
#error "this unit needs Clang 19 or later (__builtin_clzg, __builtin_ctzg, __builtin_popcountg)"
#endif

/* The type-generic builtins count within the argument's own width, without
 * promoting unsigned char or unsigned short to int. The second argument of
 * __builtin_clzg and __builtin_ctzg is the result for 0. */
#define KLISSON_STDBIT_DEFINE(suffix, type, width)                              \
  unsigned int stdc_leading_zeros_##suffix(type value) {                       \
    return (unsigned int)__builtin_clzg(value, (int)(width));                  \
  }                                                                            \
  unsigned int stdc_leading_ones_##suffix(type value) {                        \
    return (unsigned int)__builtin_clzg((type)~value, (int)(width));           \
  }                                                                            \
  unsigned int stdc_trailing_zeros_##suffix(type value) {                      \
    return (unsigned int)__builtin_ctzg(value, (int)(width));                  \
  }                                                                            \
  unsigned int stdc_trailing_ones_##suffix(type value) {                       \
    return (unsigned int)__builtin_ctzg((type)~value, (int)(width));           \
  }                                                                            \
  unsigned int stdc_first_leading_zero_##suffix(type value) {                  \
    type inverted = (type)~value;                                              \
    return inverted == 0 ? 0u : (unsigned int)__builtin_clzg(inverted) + 1u;   \
  }                                                                            \
  unsigned int stdc_first_leading_one_##suffix(type value) {                   \
    return value == 0 ? 0u : (unsigned int)__builtin_clzg(value) + 1u;         \
  }                                                                            \
  unsigned int stdc_first_trailing_zero_##suffix(type value) {                 \
    type inverted = (type)~value;                                              \
    return inverted == 0 ? 0u : (unsigned int)__builtin_ctzg(inverted) + 1u;   \
  }                                                                            \
  unsigned int stdc_first_trailing_one_##suffix(type value) {                  \
    return value == 0 ? 0u : (unsigned int)__builtin_ctzg(value) + 1u;         \
  }                                                                            \
  unsigned int stdc_count_zeros_##suffix(type value) {                         \
    return (unsigned int)__builtin_popcountg((type)~value);                    \
  }                                                                            \
  unsigned int stdc_count_ones_##suffix(type value) {                          \
    return (unsigned int)__builtin_popcountg(value);                           \
  }                                                                            \
  bool stdc_has_single_bit_##suffix(type value) {                              \
    return __builtin_popcountg(value) == 1;                                    \
  }                                                                            \
  unsigned int stdc_bit_width_##suffix(type value) {                           \
    return (width) - (unsigned int)__builtin_clzg(value, (int)(width));        \
  }                                                                            \
  type stdc_bit_floor_##suffix(type value) {                                   \
    if (value == 0) return 0;                                                  \
    return (type)((type)1 << (stdc_bit_width_##suffix(value) - 1u));           \
  }                                                                            \
  type stdc_bit_ceil_##suffix(type value) {                                    \
    if (value <= 1) return 1;                                                  \
    unsigned int shift = stdc_bit_width_##suffix((type)(value - 1));           \
    /* 0 when the power of 2 does not fit, as glibc and FreeBSD do. */         \
    if (shift >= (width)) return 0;                                            \
    return (type)((type)1 << shift);                                           \
  }

KLISSON_STDBIT_DEFINE(uc, unsigned char, UCHAR_WIDTH)
KLISSON_STDBIT_DEFINE(us, unsigned short, USHRT_WIDTH)
KLISSON_STDBIT_DEFINE(ui, unsigned int, UINT_WIDTH)
KLISSON_STDBIT_DEFINE(ul, unsigned long, ULONG_WIDTH)
KLISSON_STDBIT_DEFINE(ull, unsigned long long, ULLONG_WIDTH)
