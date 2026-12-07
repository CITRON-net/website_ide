/* Test for unit "timespec_getres". SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <time.h>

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
  return 0;
}
