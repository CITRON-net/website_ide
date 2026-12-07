/* Cross-check for unit "timespec_getres": the C23 contract, checked the same
 * way against another C library: TIME_UTC is supported, unsupported bases
 * return 0, results are repeatable, and support matches timespec_get.
 * Resolutions themselves differ between hosts, so only their properties are
 * printed. SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <time.h>

int main(void) {
  struct timespec first, again, now;
  int base = timespec_getres(&first, TIME_UTC);
  printf("TIME_UTC supported: %d\n", base == TIME_UTC);
  printf("resolution positive: %d\n", first.tv_sec > 0 || first.tv_nsec > 0);
  printf("tv_nsec in range: %d\n", first.tv_nsec >= 0 && first.tv_nsec < 1000000000);
  printf("not coarser than a second: %d\n", first.tv_sec == 0 || (first.tv_sec == 1 && first.tv_nsec == 0));
  printf("null pointer allowed: %d\n", timespec_getres(nullptr, TIME_UTC) == TIME_UTC);
  timespec_getres(&again, TIME_UTC);
  printf("repeatable: %d\n", again.tv_sec == first.tv_sec && again.tv_nsec == first.tv_nsec);
  const int bases[] = {0, -1, 99, 1000, TIME_UTC};
  for (size_t i = 0; i < sizeof bases / sizeof bases[0]; i++) {
    int getres = timespec_getres(nullptr, bases[i]);
    int get = timespec_get(&now, bases[i]);
    printf("base %d: timespec_getres %d, agrees with timespec_get %d\n", bases[i], getres,
           (getres != 0) == (get != 0));
  }
  return 0;
}
