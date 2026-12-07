// expect-error: controlling expression type 'unsigned _BitInt(7)' not compatible with any generic association type
/* C23 7.18.1 requires the type-generic functions only for unsigned types
 * and for unsigned _BitInt of a standard width (8, 16, 32 or 64 bits here).
 * Other widths are a compile-time error. SPDX-License-Identifier: MIT-0 */
#include <stdbit.h>

int main(void) {
  unsigned _BitInt(7) value = 5;
  return (int)stdc_count_ones(value);
}
