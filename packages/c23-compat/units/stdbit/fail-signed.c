// expect-error: controlling expression type 'int' not compatible with any generic association type
/* The type-generic functions take unsigned integers only.
 * SPDX-License-Identifier: MIT-0 */
#include <stdbit.h>
int main(void) { return (int)stdc_leading_zeros(-1); }
