/* SPDX-License-Identifier: MIT-0 */
#include <string.h>

void *memset_explicit(void *s, int c, size_t n) {
  memset(s, c, n);
  /* The empty assembly statement may read the memory, so the compiler must
   * keep the stores even when the program never reads the bytes again, for
   * example when it clears a password before returning. */
  __asm__ __volatile__("" : : "r"(s) : "memory");
  return s;
}
