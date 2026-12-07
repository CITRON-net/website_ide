/* SPDX-License-Identifier: MIT-0 */
#include <stdint.h>
#include <stdlib.h>

/* The largest power of 2 that divides the address: its lowest 1 bit. A null
 * pointer gives 0. */
size_t memalignment(const void *p) {
  uintptr_t address = (uintptr_t)p;
  return (size_t)(address & -address);
}
