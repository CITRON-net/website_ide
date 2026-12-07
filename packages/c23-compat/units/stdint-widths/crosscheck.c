/* Cross-check for unit "stdint-widths": the width macros have the same values
 * (exact-width and minimum-width types) or the same relations to their types
 * (the others, whose widths differ between targets) and the same types as
 * another C library's. SPDX-License-Identifier: MIT-0 */
#include <limits.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <wchar.h>

#define TYPE_NAME(x) _Generic((x), int: "int", unsigned int: "unsigned int", long: "long", \
    unsigned long: "unsigned long", long long: "long long", unsigned long long: "unsigned long long", \
    default: "other")
#define VALUE(macro) printf("%-20s %d %s\n", #macro, (int)(macro), TYPE_NAME(macro))
#define RELATION(macro, type) \
  printf("%-20s matches %-15s %d %s\n", #macro, #type, (macro) == sizeof(type) * CHAR_BIT, TYPE_NAME(macro))

/* Usable in #if, as 7.22.2 requires. */
#if INT8_WIDTH != 8 || UINT64_WIDTH != 64 || SIZE_WIDTH < 16 || INTMAX_WIDTH < 64 || PTRDIFF_WIDTH < 16
#error "width macros wrong in #if"
#endif

int main(void) {
  VALUE(INT8_WIDTH); VALUE(UINT8_WIDTH); VALUE(INT16_WIDTH); VALUE(UINT16_WIDTH);
  VALUE(INT32_WIDTH); VALUE(UINT32_WIDTH); VALUE(INT64_WIDTH); VALUE(UINT64_WIDTH);
  VALUE(INT_LEAST8_WIDTH); VALUE(UINT_LEAST8_WIDTH); VALUE(INT_LEAST16_WIDTH); VALUE(UINT_LEAST16_WIDTH);
  VALUE(INT_LEAST32_WIDTH); VALUE(UINT_LEAST32_WIDTH); VALUE(INT_LEAST64_WIDTH); VALUE(UINT_LEAST64_WIDTH);
  RELATION(INT_FAST8_WIDTH, int_fast8_t); RELATION(UINT_FAST8_WIDTH, uint_fast8_t);
  RELATION(INT_FAST16_WIDTH, int_fast16_t); RELATION(UINT_FAST16_WIDTH, uint_fast16_t);
  RELATION(INT_FAST32_WIDTH, int_fast32_t); RELATION(UINT_FAST32_WIDTH, uint_fast32_t);
  RELATION(INT_FAST64_WIDTH, int_fast64_t); RELATION(UINT_FAST64_WIDTH, uint_fast64_t);
  RELATION(INTPTR_WIDTH, intptr_t); RELATION(UINTPTR_WIDTH, uintptr_t);
  RELATION(INTMAX_WIDTH, intmax_t); RELATION(UINTMAX_WIDTH, uintmax_t);
  RELATION(PTRDIFF_WIDTH, ptrdiff_t); RELATION(SIZE_WIDTH, size_t);
  RELATION(WCHAR_WIDTH, wchar_t); RELATION(WINT_WIDTH, wint_t);
  printf("SIG_ATOMIC_WIDTH matches SIG_ATOMIC_MAX %d %s\n",
         (unsigned long long)SIG_ATOMIC_MAX == (SIG_ATOMIC_MIN < 0 ? (1ull << (SIG_ATOMIC_WIDTH - 1)) - 1
                                                                   : ((1ull << (SIG_ATOMIC_WIDTH - 1)) << 1) - 1),
         TYPE_NAME(SIG_ATOMIC_WIDTH));
  printf("signed and unsigned pairs equal: %d %d %d\n", INTPTR_WIDTH == UINTPTR_WIDTH,
         INTMAX_WIDTH == UINTMAX_WIDTH, INT_FAST16_WIDTH == UINT_FAST16_WIDTH);
  return 0;
}
