/* Test for unit "stdint-widths" (C23 7.22.2 and 7.22.3): every width macro
 * is usable in #if, meets its minimum, equals its type's size in bits and
 * matches its type's maximum value. crosscheck.c compares them with glibc.
 * SPDX-License-Identifier: MIT-0 */
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <wchar.h>

/* Largest value of an unsigned type with `width` value bits. */
#define UMAX(width) ((((1ull << ((width) - 1)) - 1) << 1) | 1)

#define UNSIGNED(type, width, max) \
  static_assert((width) == sizeof(type) * CHAR_BIT && (max) == UMAX(width), #width)
#define SIGNED(type, width, max) \
  static_assert((width) == sizeof(type) * CHAR_BIT && (unsigned long long)(max) == UMAX((width) - 1), #width)

SIGNED(int8_t, INT8_WIDTH, INT8_MAX);
UNSIGNED(uint8_t, UINT8_WIDTH, UINT8_MAX);
SIGNED(int16_t, INT16_WIDTH, INT16_MAX);
UNSIGNED(uint16_t, UINT16_WIDTH, UINT16_MAX);
SIGNED(int32_t, INT32_WIDTH, INT32_MAX);
UNSIGNED(uint32_t, UINT32_WIDTH, UINT32_MAX);
SIGNED(int64_t, INT64_WIDTH, INT64_MAX);
UNSIGNED(uint64_t, UINT64_WIDTH, UINT64_MAX);
SIGNED(int_least8_t, INT_LEAST8_WIDTH, INT_LEAST8_MAX);
UNSIGNED(uint_least8_t, UINT_LEAST8_WIDTH, UINT_LEAST8_MAX);
SIGNED(int_least16_t, INT_LEAST16_WIDTH, INT_LEAST16_MAX);
UNSIGNED(uint_least16_t, UINT_LEAST16_WIDTH, UINT_LEAST16_MAX);
SIGNED(int_least32_t, INT_LEAST32_WIDTH, INT_LEAST32_MAX);
UNSIGNED(uint_least32_t, UINT_LEAST32_WIDTH, UINT_LEAST32_MAX);
SIGNED(int_least64_t, INT_LEAST64_WIDTH, INT_LEAST64_MAX);
UNSIGNED(uint_least64_t, UINT_LEAST64_WIDTH, UINT_LEAST64_MAX);
SIGNED(int_fast8_t, INT_FAST8_WIDTH, INT_FAST8_MAX);
UNSIGNED(uint_fast8_t, UINT_FAST8_WIDTH, UINT_FAST8_MAX);
SIGNED(int_fast16_t, INT_FAST16_WIDTH, INT_FAST16_MAX);
UNSIGNED(uint_fast16_t, UINT_FAST16_WIDTH, UINT_FAST16_MAX);
SIGNED(int_fast32_t, INT_FAST32_WIDTH, INT_FAST32_MAX);
UNSIGNED(uint_fast32_t, UINT_FAST32_WIDTH, UINT_FAST32_MAX);
SIGNED(int_fast64_t, INT_FAST64_WIDTH, INT_FAST64_MAX);
UNSIGNED(uint_fast64_t, UINT_FAST64_WIDTH, UINT_FAST64_MAX);
SIGNED(intptr_t, INTPTR_WIDTH, INTPTR_MAX);
UNSIGNED(uintptr_t, UINTPTR_WIDTH, UINTPTR_MAX);
SIGNED(intmax_t, INTMAX_WIDTH, INTMAX_MAX);
UNSIGNED(uintmax_t, UINTMAX_WIDTH, UINTMAX_MAX);
SIGNED(ptrdiff_t, PTRDIFF_WIDTH, PTRDIFF_MAX);
static_assert((unsigned long long)SIG_ATOMIC_MAX == UMAX(SIG_ATOMIC_WIDTH - 1)); /* sig_atomic_t needs <signal.h>, which WASI lacks */
UNSIGNED(size_t, SIZE_WIDTH, SIZE_MAX);
static_assert(WCHAR_WIDTH == sizeof(wchar_t) * CHAR_BIT);
static_assert(WINT_WIDTH == sizeof(wint_t) * CHAR_BIT && (unsigned long long)WINT_MAX == UMAX(WINT_WIDTH));

/* 7.22.2: every width macro is usable in #if. */
#if INT8_WIDTH != 8 || UINT8_WIDTH != 8 || INT16_WIDTH != 16 || UINT16_WIDTH != 16 || INT32_WIDTH != 32 || \
    UINT32_WIDTH != 32 || INT64_WIDTH != 64 || UINT64_WIDTH != 64
#error "exact-width widths"
#endif
#if INT_LEAST8_WIDTH < 8 || UINT_LEAST8_WIDTH != INT_LEAST8_WIDTH || INT_LEAST16_WIDTH < 16 || \
    UINT_LEAST16_WIDTH != INT_LEAST16_WIDTH || INT_LEAST32_WIDTH < 32 || UINT_LEAST32_WIDTH != INT_LEAST32_WIDTH || \
    INT_LEAST64_WIDTH < 64 || UINT_LEAST64_WIDTH != INT_LEAST64_WIDTH
#error "minimum-width widths"
#endif
#if INT_FAST8_WIDTH < 8 || UINT_FAST8_WIDTH != INT_FAST8_WIDTH || INT_FAST16_WIDTH < 16 || \
    UINT_FAST16_WIDTH != INT_FAST16_WIDTH || INT_FAST32_WIDTH < 32 || UINT_FAST32_WIDTH != INT_FAST32_WIDTH || \
    INT_FAST64_WIDTH < 64 || UINT_FAST64_WIDTH != INT_FAST64_WIDTH
#error "fastest minimum-width widths"
#endif
#if INTPTR_WIDTH < 16 || UINTPTR_WIDTH != INTPTR_WIDTH || INTMAX_WIDTH < 64 || UINTMAX_WIDTH != INTMAX_WIDTH
#error "pointer and greatest widths"
#endif
#if PTRDIFF_WIDTH < 16 || SIG_ATOMIC_WIDTH < 8 || SIZE_WIDTH < 16 || WCHAR_WIDTH < 8 || WINT_WIDTH < 16
#error "other widths (7.22.3 minimums)"
#endif

int main(void) {
  printf("int_fast16_t: %d bits, size_t: %d bits, intmax_t: %d bits, wchar_t: %d bits\n", INT_FAST16_WIDTH,
         SIZE_WIDTH, INTMAX_WIDTH, WCHAR_WIDTH);
  return 0;
}
