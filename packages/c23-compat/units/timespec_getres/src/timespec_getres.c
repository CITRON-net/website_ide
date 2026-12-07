/* SPDX-License-Identifier: MIT-0 */
#define _POSIX_C_SOURCE 200809L /* for clock_getres */
#include <time.h>

/* timespec_get supports only TIME_UTC, which reads the WASI real-time clock,
 * so its resolution is that clock's resolution. */
int timespec_getres(struct timespec *ts, int base) {
  if (base != TIME_UTC) return 0;
  if (ts != nullptr) {
    struct timespec resolution;
    if (clock_getres(CLOCK_REALTIME, &resolution) != 0) return 0;
    *ts = resolution;
  }
  return base;
}
