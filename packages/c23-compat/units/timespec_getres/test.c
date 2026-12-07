/* Test for unit "timespec_getres" (C23 7.29.2): the prototype, TIME_UTC
 * supported with a resolution between 1 ns and 1 s, a null pointer accepted,
 * 0 for unsupported bases, and identical results on every call.
 * SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <time.h>

static_assert(_Generic(&timespec_getres, int (*)(struct timespec *, int): 1, default: 0),
              "int timespec_getres(struct timespec *ts, int base)");

int main(void) {
  struct timespec resolution = {.tv_sec = -1, .tv_nsec = -1};
  int base = timespec_getres(&resolution, TIME_UTC);
  printf("TIME_UTC supported: %d\n", base == TIME_UTC);
  printf("resolution between 1 ns and 1 s: %d\n",
         resolution.tv_sec == 0 && resolution.tv_nsec > 0 && resolution.tv_nsec < 1000000000);
  printf("null pointer allowed: %d\n", timespec_getres(nullptr, TIME_UTC) == TIME_UTC);
  printf("unknown base gives 0: %d\n", timespec_getres(&resolution, TIME_UTC + 41) == 0);
  struct timespec now;
  printf("timespec_get agrees: %d\n", timespec_get(&now, TIME_UTC) == TIME_UTC);
  int unsupported = 0;
  for (int base = -1000; base <= 1000; base++) {
    if (base == TIME_UTC) continue;
    if (timespec_getres(&resolution, base) != 0 || timespec_get(&now, base) != 0) unsupported++;
  }
  printf("other bases from -1000 to 1000 supported by either function: %d\n", unsupported);
  struct timespec first, again;
  timespec_getres(&first, TIME_UTC);
  bool same = true;
  for (int i = 0; i < 100; i++) {
    timespec_getres(&again, TIME_UTC);
    same = same && again.tv_sec == first.tv_sec && again.tv_nsec == first.tv_nsec;
  }
  printf("same result on 100 calls: %d\n", same);
  return 0;
}
