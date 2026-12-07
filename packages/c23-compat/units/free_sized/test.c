/* Test for unit "free_sized". SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <stdlib.h>

int main(void) {
  /* Allocate and release many blocks: a broken release would exhaust memory. */
  for (int round = 0; round < 1000; round++) {
    size_t size = 4096 + (size_t)round;
    char *block = malloc(size);
    char *aligned = aligned_alloc(64, 64 * 64);
    if (block == nullptr || aligned == nullptr) {
      printf("allocation failed in round %d\n", round);
      return 1;
    }
    block[size - 1] = 1;
    aligned[0] = 1;
    free_sized(block, size);
    free_aligned_sized(aligned, 64, 64 * 64);
  }
  free_sized(nullptr, 0);
  free_aligned_sized(nullptr, 64, 0);
  puts("1000 rounds of malloc + free_sized and aligned_alloc + free_aligned_sized");
  return 0;
}
