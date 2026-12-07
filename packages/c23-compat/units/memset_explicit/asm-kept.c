// expect-asm: call\s+memset_explicit
/* C23 7.26.6.2: the purpose of memset_explicit is to make sensitive data
 * inaccessible, so the store must happen even when the object is never read
 * again, where an optimizing compiler removes a plain memset. Compiled with
 * -O2 -S. SPDX-License-Identifier: MIT-0 */
#include <string.h>

void use(char *key);

void handle_key(void) {
  char key[32];
  use(key);
  memset_explicit(key, 0, sizeof key);
}
