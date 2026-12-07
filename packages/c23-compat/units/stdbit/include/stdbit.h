/* <stdbit.h>: bit and byte utilities (ISO/IEC 9899:2024, 7.18).
 *
 * Provided by Klisson's C23 compatibility module (unit "stdbit") because the
 * WebAssembly C library does not have this header yet. Remove the unit once it
 * does: see packages/c23-compat/README.md in the Klisson browser IDE repository.
 *
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_STDBIT_H
#define __KLISSON_C23COMPAT_STDBIT_H

#if !defined(__STDC_VERSION__) || __STDC_VERSION__ < 202311L
#error "<stdbit.h> is a C23 header: compile with -std=c23 or later"
#endif

/* C23 7.18.1: the header makes available size_t and the intN_t, uintN_t,
 * int_leastN_t and uint_leastN_t type names, and nothing else from <stddef.h>
 * or <stdint.h> (no NULL, offsetof, unreachable, INT8_MAX...). Declaring a
 * typedef again with the same type is valid C, so these agree with the C
 * library's own <stddef.h> and <stdint.h>, which may come before or after. */
typedef __SIZE_TYPE__ size_t;
typedef __INT8_TYPE__ int8_t;
typedef __UINT8_TYPE__ uint8_t;
typedef __INT16_TYPE__ int16_t;
typedef __UINT16_TYPE__ uint16_t;
typedef __INT32_TYPE__ int32_t;
typedef __UINT32_TYPE__ uint32_t;
typedef __INT64_TYPE__ int64_t;
typedef __UINT64_TYPE__ uint64_t;
typedef __INT_LEAST8_TYPE__ int_least8_t;
typedef __UINT_LEAST8_TYPE__ uint_least8_t;
typedef __INT_LEAST16_TYPE__ int_least16_t;
typedef __UINT_LEAST16_TYPE__ uint_least16_t;
typedef __INT_LEAST32_TYPE__ int_least32_t;
typedef __UINT_LEAST32_TYPE__ uint_least32_t;
typedef __INT_LEAST64_TYPE__ int_least64_t;
typedef __UINT_LEAST64_TYPE__ uint_least64_t;

#define __STDC_VERSION_STDBIT_H__ 202311L

#define __STDC_ENDIAN_LITTLE__ __ORDER_LITTLE_ENDIAN__
#define __STDC_ENDIAN_BIG__ __ORDER_BIG_ENDIAN__
#define __STDC_ENDIAN_NATIVE__ __BYTE_ORDER__

/* Number of 0 bits before the most significant 1 bit (the width for 0). */
unsigned int stdc_leading_zeros_uc(unsigned char);
unsigned int stdc_leading_zeros_us(unsigned short);
unsigned int stdc_leading_zeros_ui(unsigned int);
unsigned int stdc_leading_zeros_ul(unsigned long);
unsigned int stdc_leading_zeros_ull(unsigned long long);

/* Number of 1 bits before the most significant 0 bit. */
unsigned int stdc_leading_ones_uc(unsigned char);
unsigned int stdc_leading_ones_us(unsigned short);
unsigned int stdc_leading_ones_ui(unsigned int);
unsigned int stdc_leading_ones_ul(unsigned long);
unsigned int stdc_leading_ones_ull(unsigned long long);

/* Number of 0 bits after the least significant 1 bit (the width for 0). */
unsigned int stdc_trailing_zeros_uc(unsigned char);
unsigned int stdc_trailing_zeros_us(unsigned short);
unsigned int stdc_trailing_zeros_ui(unsigned int);
unsigned int stdc_trailing_zeros_ul(unsigned long);
unsigned int stdc_trailing_zeros_ull(unsigned long long);

/* Number of 1 bits after the least significant 0 bit. */
unsigned int stdc_trailing_ones_uc(unsigned char);
unsigned int stdc_trailing_ones_us(unsigned short);
unsigned int stdc_trailing_ones_ui(unsigned int);
unsigned int stdc_trailing_ones_ul(unsigned long);
unsigned int stdc_trailing_ones_ull(unsigned long long);

/* Position of the first 0 bit counted from the most significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_leading_zero_uc(unsigned char);
unsigned int stdc_first_leading_zero_us(unsigned short);
unsigned int stdc_first_leading_zero_ui(unsigned int);
unsigned int stdc_first_leading_zero_ul(unsigned long);
unsigned int stdc_first_leading_zero_ull(unsigned long long);

/* Position of the first 1 bit counted from the most significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_leading_one_uc(unsigned char);
unsigned int stdc_first_leading_one_us(unsigned short);
unsigned int stdc_first_leading_one_ui(unsigned int);
unsigned int stdc_first_leading_one_ul(unsigned long);
unsigned int stdc_first_leading_one_ull(unsigned long long);

/* Position of the first 0 bit counted from the least significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_trailing_zero_uc(unsigned char);
unsigned int stdc_first_trailing_zero_us(unsigned short);
unsigned int stdc_first_trailing_zero_ui(unsigned int);
unsigned int stdc_first_trailing_zero_ul(unsigned long);
unsigned int stdc_first_trailing_zero_ull(unsigned long long);

/* Position of the first 1 bit counted from the least significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_trailing_one_uc(unsigned char);
unsigned int stdc_first_trailing_one_us(unsigned short);
unsigned int stdc_first_trailing_one_ui(unsigned int);
unsigned int stdc_first_trailing_one_ul(unsigned long);
unsigned int stdc_first_trailing_one_ull(unsigned long long);

/* Number of 0 bits. */
unsigned int stdc_count_zeros_uc(unsigned char);
unsigned int stdc_count_zeros_us(unsigned short);
unsigned int stdc_count_zeros_ui(unsigned int);
unsigned int stdc_count_zeros_ul(unsigned long);
unsigned int stdc_count_zeros_ull(unsigned long long);

/* Number of 1 bits. */
unsigned int stdc_count_ones_uc(unsigned char);
unsigned int stdc_count_ones_us(unsigned short);
unsigned int stdc_count_ones_ui(unsigned int);
unsigned int stdc_count_ones_ul(unsigned long);
unsigned int stdc_count_ones_ull(unsigned long long);

/* Whether exactly one bit is 1, that is, whether the value is a power of 2. */
bool stdc_has_single_bit_uc(unsigned char);
bool stdc_has_single_bit_us(unsigned short);
bool stdc_has_single_bit_ui(unsigned int);
bool stdc_has_single_bit_ul(unsigned long);
bool stdc_has_single_bit_ull(unsigned long long);

/* Number of bits needed to represent the value (0 for 0). */
unsigned int stdc_bit_width_uc(unsigned char);
unsigned int stdc_bit_width_us(unsigned short);
unsigned int stdc_bit_width_ui(unsigned int);
unsigned int stdc_bit_width_ul(unsigned long);
unsigned int stdc_bit_width_ull(unsigned long long);

/* Largest power of 2 not greater than the value (0 for 0). */
unsigned char stdc_bit_floor_uc(unsigned char);
unsigned short stdc_bit_floor_us(unsigned short);
unsigned int stdc_bit_floor_ui(unsigned int);
unsigned long stdc_bit_floor_ul(unsigned long);
unsigned long long stdc_bit_floor_ull(unsigned long long);

/* Smallest power of 2 not less than the value, or 0 if the type cannot hold it. */
unsigned char stdc_bit_ceil_uc(unsigned char);
unsigned short stdc_bit_ceil_us(unsigned short);
unsigned int stdc_bit_ceil_ui(unsigned int);
unsigned long stdc_bit_ceil_ul(unsigned long);
unsigned long long stdc_bit_ceil_ull(unsigned long long);

/* Type-generic versions. The argument must be an unsigned integer type other
 * than bool, or an unsigned _BitInt of width 8, 16, 32 or 64. Any other type,
 * including a signed one, is a compile-time error. The argument is evaluated
 * once. */
#define __KLISSON_STDBIT_GENERIC(__name, __value)                               \
  _Generic((__value),                                                          \
      unsigned char: __name##_uc,                                              \
      unsigned short: __name##_us,                                             \
      unsigned int: __name##_ui,                                               \
      unsigned long: __name##_ul,                                              \
      unsigned long long: __name##_ull,                                        \
      unsigned _BitInt(8): __name##_uc,                                        \
      unsigned _BitInt(16): __name##_us,                                       \
      unsigned _BitInt(32): __name##_ui,                                       \
      unsigned _BitInt(64): __name##_ull)(__value)

#define stdc_leading_zeros(__value) __KLISSON_STDBIT_GENERIC(stdc_leading_zeros, __value)
#define stdc_leading_ones(__value) __KLISSON_STDBIT_GENERIC(stdc_leading_ones, __value)
#define stdc_trailing_zeros(__value) __KLISSON_STDBIT_GENERIC(stdc_trailing_zeros, __value)
#define stdc_trailing_ones(__value) __KLISSON_STDBIT_GENERIC(stdc_trailing_ones, __value)
#define stdc_first_leading_zero(__value) __KLISSON_STDBIT_GENERIC(stdc_first_leading_zero, __value)
#define stdc_first_leading_one(__value) __KLISSON_STDBIT_GENERIC(stdc_first_leading_one, __value)
#define stdc_first_trailing_zero(__value) __KLISSON_STDBIT_GENERIC(stdc_first_trailing_zero, __value)
#define stdc_first_trailing_one(__value) __KLISSON_STDBIT_GENERIC(stdc_first_trailing_one, __value)
#define stdc_count_zeros(__value) __KLISSON_STDBIT_GENERIC(stdc_count_zeros, __value)
#define stdc_count_ones(__value) __KLISSON_STDBIT_GENERIC(stdc_count_ones, __value)
#define stdc_has_single_bit(__value) __KLISSON_STDBIT_GENERIC(stdc_has_single_bit, __value)
#define stdc_bit_width(__value) __KLISSON_STDBIT_GENERIC(stdc_bit_width, __value)

/* These two return the argument's own type, as C23 requires. */
#define stdc_bit_floor(__value)                                                \
  _Generic((__value),                                                          \
      unsigned char: stdc_bit_floor_uc,                                        \
      unsigned short: stdc_bit_floor_us,                                       \
      unsigned int: stdc_bit_floor_ui,                                         \
      unsigned long: stdc_bit_floor_ul,                                        \
      unsigned long long: stdc_bit_floor_ull,                                  \
      unsigned _BitInt(8): __klisson_stdbit_floor_u8,                           \
      unsigned _BitInt(16): __klisson_stdbit_floor_u16,                         \
      unsigned _BitInt(32): __klisson_stdbit_floor_u32,                         \
      unsigned _BitInt(64): __klisson_stdbit_floor_u64)(__value)
#define stdc_bit_ceil(__value)                                                 \
  _Generic((__value),                                                          \
      unsigned char: stdc_bit_ceil_uc,                                         \
      unsigned short: stdc_bit_ceil_us,                                        \
      unsigned int: stdc_bit_ceil_ui,                                          \
      unsigned long: stdc_bit_ceil_ul,                                         \
      unsigned long long: stdc_bit_ceil_ull,                                   \
      unsigned _BitInt(8): __klisson_stdbit_ceil_u8,                            \
      unsigned _BitInt(16): __klisson_stdbit_ceil_u16,                          \
      unsigned _BitInt(32): __klisson_stdbit_ceil_u32,                          \
      unsigned _BitInt(64): __klisson_stdbit_ceil_u64)(__value)

/* Helpers for the _BitInt cases above: same result, converted back. */
static inline unsigned _BitInt(8) __klisson_stdbit_floor_u8(unsigned _BitInt(8) __value) {
  return (unsigned _BitInt(8))stdc_bit_floor_uc((unsigned char)__value);
}
static inline unsigned _BitInt(16) __klisson_stdbit_floor_u16(unsigned _BitInt(16) __value) {
  return (unsigned _BitInt(16))stdc_bit_floor_us((unsigned short)__value);
}
static inline unsigned _BitInt(32) __klisson_stdbit_floor_u32(unsigned _BitInt(32) __value) {
  return (unsigned _BitInt(32))stdc_bit_floor_ui((unsigned int)__value);
}
static inline unsigned _BitInt(64) __klisson_stdbit_floor_u64(unsigned _BitInt(64) __value) {
  return (unsigned _BitInt(64))stdc_bit_floor_ull((unsigned long long)__value);
}
static inline unsigned _BitInt(8) __klisson_stdbit_ceil_u8(unsigned _BitInt(8) __value) {
  return (unsigned _BitInt(8))stdc_bit_ceil_uc((unsigned char)__value);
}
static inline unsigned _BitInt(16) __klisson_stdbit_ceil_u16(unsigned _BitInt(16) __value) {
  return (unsigned _BitInt(16))stdc_bit_ceil_us((unsigned short)__value);
}
static inline unsigned _BitInt(32) __klisson_stdbit_ceil_u32(unsigned _BitInt(32) __value) {
  return (unsigned _BitInt(32))stdc_bit_ceil_ui((unsigned int)__value);
}
static inline unsigned _BitInt(64) __klisson_stdbit_ceil_u64(unsigned _BitInt(64) __value) {
  return (unsigned _BitInt(64))stdc_bit_ceil_ull((unsigned long long)__value);
}

#endif
