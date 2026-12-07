/* Test for unit "memalignment". SPDX-License-Identifier: MIT-0 */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

int main(void) {
  alignas(64) static unsigned char buffer[256];
  printf("null pointer: %zu\n", memalignment(nullptr));
  printf("64-byte aligned array: %d\n", memalignment(buffer) >= 64);
  printf("one byte further: %zu, two bytes: %zu, eight bytes: %zu\n", memalignment(buffer + 1),
         memalignment(buffer + 2), memalignment(buffer + 8));
  printf("equals the lowest set bit of the address: %d\n",
         memalignment(buffer + 24) == ((uintptr_t)(buffer + 24) & -(uintptr_t)(buffer + 24)));
  void *block = aligned_alloc(128, 256);
  if (block == nullptr) return 1;
  printf("aligned_alloc(128, ...): %d\n", memalignment(block) >= 128);
  free(block);
  int number = 0;
  printf("an int is suitably aligned for int: %d\n", memalignment(&number) >= alignof(int));
  return 0;
}
