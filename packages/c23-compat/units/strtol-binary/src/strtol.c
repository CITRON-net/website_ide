/* strtol, strtoll, strtoul, strtoull, strtoimax and strtoumax for C23
 * programs: the C library's functions, plus the 0b and 0B prefixes.
 * SPDX-License-Identifier: MIT-0 */
#include <ctype.h>
#include <inttypes.h>
#include <limits.h>
#include <stdlib.h>

#define CHAR char
#define LITERAL(c) c
#define IS_SPACE(c) isspace((unsigned char)(c))
#include "binary_prefix.h"

REPLACE_SIGNED(strtol, long, LONG_MIN, LONG_MAX)
REPLACE_SIGNED(strtoll, long long, LLONG_MIN, LLONG_MAX)
REPLACE_SIGNED(strtoimax, intmax_t, INTMAX_MIN, INTMAX_MAX)
REPLACE_UNSIGNED(strtoul, unsigned long, ULONG_MAX)
REPLACE_UNSIGNED(strtoull, unsigned long long, ULLONG_MAX)
REPLACE_UNSIGNED(strtoumax, uintmax_t, UINTMAX_MAX)
