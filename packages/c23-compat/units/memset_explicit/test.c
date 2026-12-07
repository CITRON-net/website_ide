/* Test for unit "memset_explicit" (C23 7.26.6.2): the prototype, the bytes
 * written (c converted to unsigned char), the return value, zero length, and
 * every start, length and value in a small buffer compared with memset.
 * Whether the compiler keeps the call is checked by asm-kept.c.
 * SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <string.h>

/* Taking the address also shows that a real function exists (7.1.4). */
static_assert(_Generic(&memset_explicit, void *(*)(void *, int, size_t): 1, default: 0),
              "void *memset_explicit(void *s, int c, size_t n)");

int main(void) {
  char secret[] = "hunter2";
  void *result = memset_explicit(secret, 0, sizeof secret);
  bool cleared = true;
  for (size_t i = 0; i < sizeof secret; i++) cleared = cleared && secret[i] == 0;
  printf("cleared: %d, returns its first argument: %d\n", cleared, result == secret);

  unsigned char bytes[4] = {1, 2, 3, 4};
  memset_explicit(bytes + 1, 0x1FF, 2); /* converted to unsigned char: 0xFF */
  printf("bytes: %d %d %d %d\n", bytes[0], bytes[1], bytes[2], bytes[3]);
  printf("zero length returns s: %d, ", memset_explicit(bytes, 0, 0) == bytes);
  printf("and leaves the bytes: %d\n", bytes[0]);

  int mismatches = 0, cases = 0;
  for (size_t start = 0; start <= 16; start++) {
    for (size_t length = 0; start + length <= 16; length++) {
      for (int c = -300; c <= 300; c += 37) {
        unsigned char a[16], b[16];
        for (int i = 0; i < 16; i++) a[i] = b[i] = (unsigned char)(i * 7 + 1);
        void *r = memset_explicit(a + start, c, length);
        memset(b + start, c, length);
        if (r != a + start || memcmp(a, b, sizeof a) != 0) mismatches++;
        cases++;
      }
    }
  }
  printf("%d starts, lengths and values compared with memset: %d mismatches\n", cases, mismatches);
  return 0;
}
