/* SPDX-License-Identifier: MIT-0 */
#include <stdlib.h>

/* The size (and alignment) must be the ones the block was allocated with;
 * anything else is undefined behaviour. The allocator does not need them, so
 * both functions release the block exactly as free does. */
void free_sized(void *ptr, size_t size) {
  (void)size;
  free(ptr);
}

void free_aligned_sized(void *ptr, size_t alignment, size_t size) {
  (void)alignment;
  (void)size;
  free(ptr);
}
