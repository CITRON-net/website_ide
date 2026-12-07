/* <stdbit.h>: bit and byte utilities (ISO/IEC 9899:2024, 7.18).
 *
 * Provided by Citron's C23 compatibility module (unit "stdbit") because the
 * WebAssembly C library does not have this header yet. Remove the unit once it
 * does: see packages/c23-compat/README.md in the Citron browser IDE repository.
 *
 * SPDX-License-Identifier: MIT-0 */
#ifndef __CITRON_C23COMPAT_STDBIT_H
#define __CITRON_C23COMPAT_STDBIT_H

#if !defined(__STDC_VERSION__) || __STDC_VERSION__ < 202311L
#error "<stdbit.h> is a C23 header: compile with -std=c23 or later"
#endif

/* The header also makes size_t and the <stdint.h> integer types available. */
#include <stddef.h>
#include <stdint.h>

#define __STDC_VERSION_STDBIT_H__ 202311L

#define __STDC_ENDIAN_LITTLE__ __ORDER_LITTLE_ENDIAN__
#define __STDC_ENDIAN_BIG__ __ORDER_BIG_ENDIAN__
#define __STDC_ENDIAN_NATIVE__ __BYTE_ORDER__

/* Number of 0 bits before the most significant 1 bit (the width for 0). */
unsigned int stdc_leading_zeros_uc(unsigned char value);
unsigned int stdc_leading_zeros_us(unsigned short value);
unsigned int stdc_leading_zeros_ui(unsigned int value);
unsigned int stdc_leading_zeros_ul(unsigned long value);
unsigned int stdc_leading_zeros_ull(unsigned long long value);

/* Number of 1 bits before the most significant 0 bit. */
unsigned int stdc_leading_ones_uc(unsigned char value);
unsigned int stdc_leading_ones_us(unsigned short value);
unsigned int stdc_leading_ones_ui(unsigned int value);
unsigned int stdc_leading_ones_ul(unsigned long value);
unsigned int stdc_leading_ones_ull(unsigned long long value);

/* Number of 0 bits after the least significant 1 bit (the width for 0). */
unsigned int stdc_trailing_zeros_uc(unsigned char value);
unsigned int stdc_trailing_zeros_us(unsigned short value);
unsigned int stdc_trailing_zeros_ui(unsigned int value);
unsigned int stdc_trailing_zeros_ul(unsigned long value);
unsigned int stdc_trailing_zeros_ull(unsigned long long value);

/* Number of 1 bits after the least significant 0 bit. */
unsigned int stdc_trailing_ones_uc(unsigned char value);
unsigned int stdc_trailing_ones_us(unsigned short value);
unsigned int stdc_trailing_ones_ui(unsigned int value);
unsigned int stdc_trailing_ones_ul(unsigned long value);
unsigned int stdc_trailing_ones_ull(unsigned long long value);

/* Position of the first 0 bit counted from the most significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_leading_zero_uc(unsigned char value);
unsigned int stdc_first_leading_zero_us(unsigned short value);
unsigned int stdc_first_leading_zero_ui(unsigned int value);
unsigned int stdc_first_leading_zero_ul(unsigned long value);
unsigned int stdc_first_leading_zero_ull(unsigned long long value);

/* Position of the first 1 bit counted from the most significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_leading_one_uc(unsigned char value);
unsigned int stdc_first_leading_one_us(unsigned short value);
unsigned int stdc_first_leading_one_ui(unsigned int value);
unsigned int stdc_first_leading_one_ul(unsigned long value);
unsigned int stdc_first_leading_one_ull(unsigned long long value);

/* Position of the first 0 bit counted from the least significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_trailing_zero_uc(unsigned char value);
unsigned int stdc_first_trailing_zero_us(unsigned short value);
unsigned int stdc_first_trailing_zero_ui(unsigned int value);
unsigned int stdc_first_trailing_zero_ul(unsigned long value);
unsigned int stdc_first_trailing_zero_ull(unsigned long long value);

/* Position of the first 1 bit counted from the least significant bit, which is
 * position 1; 0 when there is none. */
unsigned int stdc_first_trailing_one_uc(unsigned char value);
unsigned int stdc_first_trailing_one_us(unsigned short value);
unsigned int stdc_first_trailing_one_ui(unsigned int value);
unsigned int stdc_first_trailing_one_ul(unsigned long value);
unsigned int stdc_first_trailing_one_ull(unsigned long long value);

/* Number of 0 bits. */
unsigned int stdc_count_zeros_uc(unsigned char value);
unsigned int stdc_count_zeros_us(unsigned short value);
unsigned int stdc_count_zeros_ui(unsigned int value);
unsigned int stdc_count_zeros_ul(unsigned long value);
unsigned int stdc_count_zeros_ull(unsigned long long value);

/* Number of 1 bits. */
unsigned int stdc_count_ones_uc(unsigned char value);
unsigned int stdc_count_ones_us(unsigned short value);
unsigned int stdc_count_ones_ui(unsigned int value);
unsigned int stdc_count_ones_ul(unsigned long value);
unsigned int stdc_count_ones_ull(unsigned long long value);

/* Whether exactly one bit is 1, that is, whether the value is a power of 2. */
bool stdc_has_single_bit_uc(unsigned char value);
bool stdc_has_single_bit_us(unsigned short value);
bool stdc_has_single_bit_ui(unsigned int value);
bool stdc_has_single_bit_ul(unsigned long value);
bool stdc_has_single_bit_ull(unsigned long long value);

/* Number of bits needed to represent the value (0 for 0). */
unsigned int stdc_bit_width_uc(unsigned char value);
unsigned int stdc_bit_width_us(unsigned short value);
unsigned int stdc_bit_width_ui(unsigned int value);
unsigned int stdc_bit_width_ul(unsigned long value);
unsigned int stdc_bit_width_ull(unsigned long long value);

/* Largest power of 2 not greater than the value (0 for 0). */
unsigned char stdc_bit_floor_uc(unsigned char value);
unsigned short stdc_bit_floor_us(unsigned short value);
unsigned int stdc_bit_floor_ui(unsigned int value);
unsigned long stdc_bit_floor_ul(unsigned long value);
unsigned long long stdc_bit_floor_ull(unsigned long long value);

/* Smallest power of 2 not less than the value, or 0 if the type cannot hold it. */
unsigned char stdc_bit_ceil_uc(unsigned char value);
unsigned short stdc_bit_ceil_us(unsigned short value);
unsigned int stdc_bit_ceil_ui(unsigned int value);
unsigned long stdc_bit_ceil_ul(unsigned long value);
unsigned long long stdc_bit_ceil_ull(unsigned long long value);

/* Type-generic versions. The argument must be an unsigned integer type other
 * than bool, or an unsigned _BitInt of width 8, 16, 32 or 64. Any other type,
 * including a signed one, is a compile-time error. The argument is evaluated
 * once. */
#define __CITRON_STDBIT_GENERIC(name, value)                                   \
  _Generic((value),                                                            \
      unsigned char: name##_uc,                                                \
      unsigned short: name##_us,                                               \
      unsigned int: name##_ui,                                                 \
      unsigned long: name##_ul,                                                \
      unsigned long long: name##_ull,                                          \
      unsigned _BitInt(8): name##_uc,                                          \
      unsigned _BitInt(16): name##_us,                                         \
      unsigned _BitInt(32): name##_ui,                                         \
      unsigned _BitInt(64): name##_ull)(value)

#define stdc_leading_zeros(value) __CITRON_STDBIT_GENERIC(stdc_leading_zeros, value)
#define stdc_leading_ones(value) __CITRON_STDBIT_GENERIC(stdc_leading_ones, value)
#define stdc_trailing_zeros(value) __CITRON_STDBIT_GENERIC(stdc_trailing_zeros, value)
#define stdc_trailing_ones(value) __CITRON_STDBIT_GENERIC(stdc_trailing_ones, value)
#define stdc_first_leading_zero(value) __CITRON_STDBIT_GENERIC(stdc_first_leading_zero, value)
#define stdc_first_leading_one(value) __CITRON_STDBIT_GENERIC(stdc_first_leading_one, value)
#define stdc_first_trailing_zero(value) __CITRON_STDBIT_GENERIC(stdc_first_trailing_zero, value)
#define stdc_first_trailing_one(value) __CITRON_STDBIT_GENERIC(stdc_first_trailing_one, value)
#define stdc_count_zeros(value) __CITRON_STDBIT_GENERIC(stdc_count_zeros, value)
#define stdc_count_ones(value) __CITRON_STDBIT_GENERIC(stdc_count_ones, value)
#define stdc_has_single_bit(value) __CITRON_STDBIT_GENERIC(stdc_has_single_bit, value)
#define stdc_bit_width(value) __CITRON_STDBIT_GENERIC(stdc_bit_width, value)

/* These two return the argument's own type, as C23 requires. */
#define stdc_bit_floor(value)                                                  \
  _Generic((value),                                                            \
      unsigned char: stdc_bit_floor_uc,                                        \
      unsigned short: stdc_bit_floor_us,                                       \
      unsigned int: stdc_bit_floor_ui,                                         \
      unsigned long: stdc_bit_floor_ul,                                        \
      unsigned long long: stdc_bit_floor_ull,                                  \
      unsigned _BitInt(8): __citron_stdbit_floor_u8,                           \
      unsigned _BitInt(16): __citron_stdbit_floor_u16,                         \
      unsigned _BitInt(32): __citron_stdbit_floor_u32,                         \
      unsigned _BitInt(64): __citron_stdbit_floor_u64)(value)
#define stdc_bit_ceil(value)                                                   \
  _Generic((value),                                                            \
      unsigned char: stdc_bit_ceil_uc,                                         \
      unsigned short: stdc_bit_ceil_us,                                        \
      unsigned int: stdc_bit_ceil_ui,                                          \
      unsigned long: stdc_bit_ceil_ul,                                         \
      unsigned long long: stdc_bit_ceil_ull,                                   \
      unsigned _BitInt(8): __citron_stdbit_ceil_u8,                            \
      unsigned _BitInt(16): __citron_stdbit_ceil_u16,                          \
      unsigned _BitInt(32): __citron_stdbit_ceil_u32,                          \
      unsigned _BitInt(64): __citron_stdbit_ceil_u64)(value)

/* Helpers for the _BitInt cases above: same result, converted back. */
static inline unsigned _BitInt(8) __citron_stdbit_floor_u8(unsigned _BitInt(8) value) {
  return (unsigned _BitInt(8))stdc_bit_floor_uc((unsigned char)value);
}
static inline unsigned _BitInt(16) __citron_stdbit_floor_u16(unsigned _BitInt(16) value) {
  return (unsigned _BitInt(16))stdc_bit_floor_us((unsigned short)value);
}
static inline unsigned _BitInt(32) __citron_stdbit_floor_u32(unsigned _BitInt(32) value) {
  return (unsigned _BitInt(32))stdc_bit_floor_ui((unsigned int)value);
}
static inline unsigned _BitInt(64) __citron_stdbit_floor_u64(unsigned _BitInt(64) value) {
  return (unsigned _BitInt(64))stdc_bit_floor_ull((unsigned long long)value);
}
static inline unsigned _BitInt(8) __citron_stdbit_ceil_u8(unsigned _BitInt(8) value) {
  return (unsigned _BitInt(8))stdc_bit_ceil_uc((unsigned char)value);
}
static inline unsigned _BitInt(16) __citron_stdbit_ceil_u16(unsigned _BitInt(16) value) {
  return (unsigned _BitInt(16))stdc_bit_ceil_us((unsigned short)value);
}
static inline unsigned _BitInt(32) __citron_stdbit_ceil_u32(unsigned _BitInt(32) value) {
  return (unsigned _BitInt(32))stdc_bit_ceil_ui((unsigned int)value);
}
static inline unsigned _BitInt(64) __citron_stdbit_ceil_u64(unsigned _BitInt(64) value) {
  return (unsigned _BitInt(64))stdc_bit_ceil_ull((unsigned long long)value);
}

#endif
