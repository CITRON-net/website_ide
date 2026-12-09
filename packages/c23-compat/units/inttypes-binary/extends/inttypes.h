/* The PRIb, PRIB and SCNb macros (C23 7.8.1) for the b and B conversions that
 * units "printf-c23" and "scanf-c23" add. PRIB is optional in C23 and defined
 * because printf supports B. Unit "inttypes-binary" of Klisson's C23
 * compatibility module.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_INTTYPES_BINARY
#define __KLISSON_C23COMPAT_INTTYPES_BINARY
/* The 64-bit types (int64_t, int_least64_t, int_fast64_t and intmax_t) are
 * long when long has 64 bits and long long otherwise, as in Clang's
 * <stdint.h> on the WebAssembly targets; intptr_t is always long. */
#if __LONG_WIDTH__ == 64
#define __KLISSON_C23COMPAT_INT64 "l"
#else
#define __KLISSON_C23COMPAT_INT64 "ll"
#endif

/* printf promotes the types narrower than int, so they need no modifier. */
#define PRIb8 "b"
#define PRIb16 "b"
#define PRIb32 "b"
#define PRIb64 __KLISSON_C23COMPAT_INT64 "b"
#define PRIbLEAST8 "b"
#define PRIbLEAST16 "b"
#define PRIbLEAST32 "b"
#define PRIbLEAST64 __KLISSON_C23COMPAT_INT64 "b"
#define PRIbFAST8 "b"
#define PRIbFAST16 "b"
#define PRIbFAST32 "b"
#define PRIbFAST64 __KLISSON_C23COMPAT_INT64 "b"
#define PRIbMAX __KLISSON_C23COMPAT_INT64 "b"
#define PRIbPTR "lb"
#define PRIB8 "B"
#define PRIB16 "B"
#define PRIB32 "B"
#define PRIB64 __KLISSON_C23COMPAT_INT64 "B"
#define PRIBLEAST8 "B"
#define PRIBLEAST16 "B"
#define PRIBLEAST32 "B"
#define PRIBLEAST64 __KLISSON_C23COMPAT_INT64 "B"
#define PRIBFAST8 "B"
#define PRIBFAST16 "B"
#define PRIBFAST32 "B"
#define PRIBFAST64 __KLISSON_C23COMPAT_INT64 "B"
#define PRIBMAX __KLISSON_C23COMPAT_INT64 "B"
#define PRIBPTR "lB"

/* scanf stores through a pointer, so each macro names the exact type, and the
 * fastest types follow their width. */
#define SCNb8 "hhb"
#define SCNb16 "hb"
#define SCNb32 "b"
#define SCNb64 __KLISSON_C23COMPAT_INT64 "b"
#define SCNbLEAST8 "hhb"
#define SCNbLEAST16 "hb"
#define SCNbLEAST32 "b"
#define SCNbLEAST64 __KLISSON_C23COMPAT_INT64 "b"
#define SCNbFAST8 "hhb"
#if INT_FAST16_MAX == INT16_MAX
#define SCNbFAST16 "hb"
#elif INT_FAST16_MAX == INT32_MAX
#define SCNbFAST16 "b"
#else
#define SCNbFAST16 __KLISSON_C23COMPAT_INT64 "b"
#endif
#if INT_FAST32_MAX == INT32_MAX
#define SCNbFAST32 "b"
#else
#define SCNbFAST32 __KLISSON_C23COMPAT_INT64 "b"
#endif
#define SCNbFAST64 __KLISSON_C23COMPAT_INT64 "b"
#define SCNbMAX __KLISSON_C23COMPAT_INT64 "b"
#define SCNbPTR "lb"
#endif
