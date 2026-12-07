/* Test for unit "memset_explicit". SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <string.h>

int main(void) {
  char secret[] = "hunter2";
  void *result = memset_explicit(secret, 0, sizeof secret);
  bool cleared = true;
  for (size_t i = 0; i < sizeof secret; i++) cleared = cleared && secret[i] == 0;
  printf("cleared: %d, returns its first argument: %d\n", cleared, result == secret);

  unsigned char bytes[4] = {1, 2, 3, 4};
  memset_explicit(bytes + 1, 0x1FF, 2); /* converted to unsigned char: 0xFF */
  printf("bytes: %d %d %d %d\n", bytes[0], bytes[1], bytes[2], bytes[3]);
  memset_explicit(bytes, 0, 0);
  printf("zero length leaves them: %d\n", bytes[0]);
  return 0;
}
