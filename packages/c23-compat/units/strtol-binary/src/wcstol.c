/* wcstol, wcstoll, wcstoul, wcstoull, wcstoimax and wcstoumax for C23
 * programs: the C library's functions, plus the 0b and 0B prefixes.
 * SPDX-License-Identifier: MIT-0 */
#include <inttypes.h>
#include <limits.h>
#include <wchar.h>
#include <wctype.h>

#define CHAR wchar_t
#define LITERAL(c) L##c
#define IS_SPACE(c) iswspace((wint_t)(c))
#include "binary_prefix.h"

REPLACE_SIGNED(wcstol, long, LONG_MIN, LONG_MAX)
REPLACE_SIGNED(wcstoll, long long, LLONG_MIN, LLONG_MAX)
REPLACE_SIGNED(wcstoimax, intmax_t, INTMAX_MIN, INTMAX_MAX)
REPLACE_UNSIGNED(wcstoul, unsigned long, ULONG_MAX)
REPLACE_UNSIGNED(wcstoull, unsigned long long, ULLONG_MAX)
REPLACE_UNSIGNED(wcstoumax, uintmax_t, UINTMAX_MAX)
