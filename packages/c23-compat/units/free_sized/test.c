/* Test for unit "free_sized" (C23 7.24.3): the prototypes, null pointers,
 * and memory from malloc, calloc, realloc and aligned_alloc really released,
 * since a block that is not freed would exhaust the program's 64 MiB.
 * SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <stdlib.h>

static_assert(_Generic(&free_sized, void (*)(void *, size_t): 1, default: 0),
              "void free_sized(void *ptr, size_t size)");
static_assert(_Generic(&free_aligned_sized, void (*)(void *, size_t, size_t): 1, default: 0),
              "void free_aligned_sized(void *ptr, size_t alignment, size_t size)");

int main(void) {
  /* 1000 rounds of 1 MiB each: 1000 MiB in total, far above the 64 MiB limit. */
  const size_t big = 1024 * 1024;
  for (int round = 0; round < 1000; round++) {
    char *block = malloc(big);
    char *zeroed = calloc(big / 16, 16);
    char *grown = realloc(nullptr, 100);
    if (block == nullptr || zeroed == nullptr || grown == nullptr) {
      printf("allocation failed in round %d\n", round);
      return 1;
    }
    char *regrown = realloc(grown, big / 2);
    if (regrown == nullptr) return 1;
    block[0] = block[big - 1] = (char)round;
    free_sized(block, big);
    free_sized(zeroed, (big / 16) * 16);
    free_sized(regrown, big / 2);
  }
  puts("1000 rounds of malloc, calloc and realloc released with free_sized");

  const size_t alignments[] = {1, 2, 8, 16, 64, 4096, 65536};
  for (int round = 0; round < 100; round++) {
    for (size_t i = 0; i < sizeof alignments / sizeof alignments[0]; i++) {
      size_t size = alignments[i] * ((big / 4) / alignments[i] + 1);
      void *block = aligned_alloc(alignments[i], size);
      if (block == nullptr) {
        printf("aligned_alloc(%zu, %zu) failed in round %d\n", alignments[i], size, round);
        return 1;
      }
      free_aligned_sized(block, alignments[i], size);
    }
  }
  puts("100 rounds of aligned_alloc released with free_aligned_sized");

  free_sized(nullptr, 0);
  free_sized(nullptr, 12345);
  free_aligned_sized(nullptr, 64, 0);
  puts("null pointers do nothing");
  return 0;
}
