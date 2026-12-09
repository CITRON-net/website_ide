/* Shared by strtol.c (narrow strings) and wcstol.c (wide strings) of unit
 * "strtol-binary". Before including it, define:
 *
 *   CHAR        the character type, char or wchar_t
 *   LITERAL(c)  the character literal c as a CHAR, 'c' or L'c'
 *   IS_SPACE(c) isspace or iswspace
 *
 * It defines read_binary() and the REPLACE_SIGNED and REPLACE_UNSIGNED macros
 * that define one replacement function each.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <stdint.h>

/* The subject sequence C23 adds (7.24.1.7): after optional white space and an
 * optional sign, 0b or 0B and then binary digits, when base is 0 or 2.
 *
 * If s starts with one, stores its value's magnitude (saturated at
 * UINTMAX_MAX, with *overflow set), its sign and the first character after
 * its last digit, and returns true. Otherwise returns false and the caller
 * hands the whole call to the C library, which already treats every other
 * input as C23 says: that includes "0b" not followed by a binary digit, where
 * the subject sequence is only the "0". */
static bool read_binary(const CHAR *s, int base, const CHAR **stop, uintmax_t *magnitude,
                        bool *negative, bool *overflow) {
  if (base != 0 && base != 2) return false;
  while (IS_SPACE(*s)) s++;
  *negative = *s == LITERAL('-');
  if (*s == LITERAL('+') || *s == LITERAL('-')) s++;
  if (s[0] != LITERAL('0') || (s[1] != LITERAL('b') && s[1] != LITERAL('B'))) return false;
  s += 2;
  if (*s != LITERAL('0') && *s != LITERAL('1')) return false;
  *magnitude = 0;
  *overflow = false;
  // Every digit belongs to the subject sequence, even after an overflow.
  for (; *s == LITERAL('0') || *s == LITERAL('1'); s++) {
    if (*magnitude > UINTMAX_MAX / 2) *overflow = true;
    else *magnitude = *magnitude * 2 + (uintmax_t)(*s == LITERAL('1'));
  }
  *stop = s;
  return true;
}

/* A replacement for the signed function `name`, returning T in [MIN, MAX].
 * Out of range: MIN or MAX, and errno is ERANGE (7.24.1.7p8). */
#define REPLACE_SIGNED(name, T, MIN, MAX)                                                      \
  extern T __klisson_libc_##name(const CHAR *restrict, CHAR **restrict, int) __asm__(#name); \
  T __klisson_c23_##name(const CHAR *restrict s, CHAR **restrict end, int base) {             \
    const CHAR *stop;                                                                          \
    uintmax_t magnitude;                                                                       \
    bool negative, overflow;                                                                   \
    if (!read_binary(s, base, &stop, &magnitude, &negative, &overflow))                        \
      return __klisson_libc_##name(s, end, base);                                              \
    if (end != nullptr) *end = (CHAR *)stop;                                                   \
    if (overflow || magnitude > (uintmax_t)(MAX) + negative) {                                 \
      errno = ERANGE;                                                                          \
      return negative ? (MIN) : (MAX);                                                         \
    }                                                                                          \
    /* -(magnitude - 1) - 1 also gives MIN, whose magnitude is MAX + 1. */                     \
    return negative && magnitude != 0 ? -(T)(magnitude - 1) - 1 : (T)magnitude;                \
  }

/* A replacement for the unsigned function `name`, returning T in [0, MAX]. As
 * for any other base, a minus sign negates the value in T (7.24.1.7p5), and a
 * magnitude above MAX gives MAX with errno ERANGE, whatever the sign. */
#define REPLACE_UNSIGNED(name, T, MAX)                                                         \
  extern T __klisson_libc_##name(const CHAR *restrict, CHAR **restrict, int) __asm__(#name); \
  T __klisson_c23_##name(const CHAR *restrict s, CHAR **restrict end, int base) {             \
    const CHAR *stop;                                                                          \
    uintmax_t magnitude;                                                                       \
    bool negative, overflow;                                                                   \
    if (!read_binary(s, base, &stop, &magnitude, &negative, &overflow))                        \
      return __klisson_libc_##name(s, end, base);                                              \
    if (end != nullptr) *end = (CHAR *)stop;                                                   \
    if (overflow || magnitude > (MAX)) {                                                       \
      errno = ERANGE;                                                                          \
      return (MAX);                                                                            \
    }                                                                                          \
    return negative ? (T)(0 - (T)magnitude) : (T)magnitude;                                    \
  }
