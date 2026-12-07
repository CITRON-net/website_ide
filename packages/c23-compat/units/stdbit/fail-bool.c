// expect-error: controlling expression type 'bool' not compatible with any generic association type
/* C23 excludes bool from the type-generic functions.
 * SPDX-License-Identifier: MIT-0 */
#include <stdbit.h>
int main(void) { return (int)stdc_count_ones(true); }
