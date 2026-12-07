/* Cross-check for unit "string-posix-names": memccpy and strndup behave like
 * another C library's, for every stop character and length on a few strings,
 * including embedded and missing terminators. SPDX-License-Identifier: MIT-0 */
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
  static const char source[] = "hello, world\0after";
  const int stops[] = {'h', 'o', ',', 'd', '\0', 'z', 'l' + 256, -1};
  for (size_t s = 0; s < sizeof stops / sizeof stops[0]; s++) {
    for (size_t n = 0; n <= sizeof source; n++) {
      char target[sizeof source + 1];
      memset(target, '#', sizeof target);
      char *end = memccpy(target, source, stops[s], n);
      printf("memccpy c=%d n=%zu -> %td \"", stops[s], n, end == nullptr ? (ptrdiff_t)-1 : end - target);
      for (size_t i = 0; i < sizeof target; i++) putchar(target[i] == '\0' ? '0' : target[i]);
      puts("\"");
    }
  }
  const char *const strings[] = {"", "a", "hello", "hello, world"};
  for (size_t s = 0; s < sizeof strings / sizeof strings[0]; s++) {
    for (size_t n = 0; n <= 14; n++) {
      char *copy = strndup(strings[s], n);
      if (copy == nullptr) return 1;
      printf("strndup(\"%s\", %zu) -> \"%s\" length %zu, new object %d\n", strings[s], n, copy, strlen(copy),
             copy != strings[s]);
      free(copy);
    }
    char *copy = strndup(strings[s], SIZE_MAX);
    if (copy == nullptr) return 1;
    printf("strndup(\"%s\", SIZE_MAX) -> \"%s\"\n", strings[s], copy);
    free(copy);
  }
  /* strndup stops at n even when the array has no terminator there. */
  const char unterminated[3] = {'a', 'b', 'c'};
  char *copy = strndup(unterminated, sizeof unterminated);
  if (copy == nullptr) return 1;
  printf("unterminated -> \"%s\"\n", copy);
  free(copy);
  return 0;
}
