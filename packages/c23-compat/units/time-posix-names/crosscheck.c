/* Cross-check for unit "time-posix-names": gmtime_r, localtime_r (in UTC) and
 * timegm give the same broken-down and calendar times as another C library,
 * for edge dates, pseudo-random times, and timegm's normalization of
 * out-of-range fields. The time zone is UTC in both runs.
 * SPDX-License-Identifier: MIT-0 */
#include <stdint.h>
#include <stdio.h>
#include <time.h>

static uint64_t state = 0xA4093822299F31D0u;
static uint64_t next_random(void) { /* splitmix64 */
  uint64_t z = (state += 0x9E3779B97F4A7C15u);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9u;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBu;
  return z ^ (z >> 31);
}

static void show(const char *label, long long t, const struct tm *tm) {
  printf("%s %lld -> %d-%02d-%02d %02d:%02d:%02d wday %d yday %d dst %d\n", label, t, tm->tm_year + 1900,
         tm->tm_mon + 1, tm->tm_mday, tm->tm_hour, tm->tm_min, tm->tm_sec, tm->tm_wday, tm->tm_yday,
         tm->tm_isdst);
}

static void check(time_t t, bool print) {
  struct tm utc, local;
  struct tm *u = gmtime_r(&t, &utc);
  struct tm *l = localtime_r(&t, &local);
  if (u != &utc || l != &local) {
    printf("%lld: returned pointer is not the buffer\n", (long long)t);
    return;
  }
  struct tm copy = utc;
  time_t back = timegm(&copy);
  if (print) show("gmtime_r", (long long)t, &utc);
  if (back != t) printf("timegm round trip of %lld gives %lld\n", (long long)t, (long long)back);
  if (utc.tm_year != local.tm_year || utc.tm_yday != local.tm_yday || utc.tm_hour != local.tm_hour ||
      utc.tm_min != local.tm_min || utc.tm_sec != local.tm_sec)
    printf("localtime_r differs from gmtime_r in UTC for %lld\n", (long long)t);
}

int main(void) {
  const long long edges[] = {0, 1, -1, 59, 86399, 86400, -86400, 951782400, 951868799, 978307200,
                             1709164800, 2147483647, 2147483648, -2147483648LL, 4102444800,
                             253402300799, -62135596800, -62135596801};
  for (size_t i = 0; i < sizeof edges / sizeof edges[0]; i++) check((time_t)edges[i], true);
  int count = 0;
  for (int i = 0; i < 100000; i++, count++) {
    long long t = (long long)(next_random() % 200000000000u) - 100000000000LL;
    check((time_t)t, false);
  }
  printf("%d pseudo-random times checked\n", count);

  /* timegm accepts fields outside their ranges and normalizes them. */
  const struct tm odd[] = {
      {.tm_year = 100, .tm_mon = 13, .tm_mday = 1},
      {.tm_year = 100, .tm_mon = 0, .tm_mday = 0},
      {.tm_year = 100, .tm_mon = 0, .tm_mday = 1, .tm_sec = -1},
      {.tm_year = 99, .tm_mon = 11, .tm_mday = 31, .tm_hour = 23, .tm_min = 59, .tm_sec = 60},
      {.tm_year = 124, .tm_mon = 1, .tm_mday = 29, .tm_hour = 48, .tm_min = -90},
      {.tm_year = 70, .tm_mon = -25, .tm_mday = 400},
      {.tm_year = -1900, .tm_mon = 0, .tm_mday = 1},
      {.tm_year = 8099, .tm_mon = 11, .tm_mday = 31, .tm_wday = 9, .tm_yday = 999},
  };
  for (size_t i = 0; i < sizeof odd / sizeof odd[0]; i++) {
    struct tm tm = odd[i];
    time_t t = timegm(&tm);
    show("timegm", (long long)t, &tm);
  }
  return 0;
}
