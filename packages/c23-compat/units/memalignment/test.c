/* Test for unit "memalignment" (C23 7.24.9): the prototype, 0 for a null
 * pointer, and for every address in a page-aligned buffer the largest power
 * of two that divides it; objects and allocations meet their alignment.
 * SPDX-License-Identifier: MIT-0 */
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static_assert(_Generic(&memalignment, size_t (*)(const void *): 1, default: 0),
              "size_t memalignment(const void *p)");

int main(void) {
  alignas(4096) static unsigned char buffer[8192];
  printf("null pointer: %zu\n", memalignment(nullptr));
  printf("4096-byte aligned array: %zu\n", memalignment(buffer) >= 4096 ? (size_t)4096 : memalignment(buffer));
  printf("one byte further: %zu, two bytes: %zu, eight bytes: %zu, 24 bytes: %zu\n", memalignment(buffer + 1),
         memalignment(buffer + 2), memalignment(buffer + 8), memalignment(buffer + 24));

  int wrong = 0;
  for (size_t offset = 1; offset < sizeof buffer; offset++) {
    const unsigned char *p = buffer + offset;
    size_t a = memalignment(p);
    uintptr_t address = (uintptr_t)p;
    bool power_of_two = a != 0 && (a & (a - 1)) == 0;
    bool divides = address % a == 0;
    bool largest = (address / a) % 2 == 1;
    if (!power_of_two || !divides || !largest) wrong++;
  }
  printf("every address in 8 KiB: %d wrong\n", wrong);

  const size_t alignments[] = {16, 64, 128, 4096};
  for (size_t i = 0; i < sizeof alignments / sizeof alignments[0]; i++) {
    void *block = aligned_alloc(alignments[i], alignments[i] * 4);
    if (block == nullptr) return 1;
    printf("aligned_alloc(%zu, ...): satisfied %d\n", alignments[i], memalignment(block) >= alignments[i]);
    free(block);
  }
  void *plain = malloc(1);
  if (plain == nullptr) return 1;
  printf("malloc meets max_align_t: %d\n", memalignment(plain) >= alignof(max_align_t));
  free(plain);

  int number = 0;
  double real = 0;
  long double longer = 0;
  struct { char c; long long l; } mixed = {0};
  printf("objects meet their types' alignment: %d %d %d %d\n", memalignment(&number) >= alignof(int),
         memalignment(&real) >= alignof(double), memalignment(&longer) >= alignof(long double),
         memalignment(&mixed.l) >= alignof(long long));
  return 0;
}
