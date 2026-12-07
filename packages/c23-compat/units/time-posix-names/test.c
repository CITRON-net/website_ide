/* Test for unit "time-posix-names". SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <time.h>

int main(void) {
  time_t moment = 951782400; /* 2000-02-29 00:00:00 UTC */
  struct tm utc;
  if (gmtime_r(&moment, &utc) != &utc) return 1;
  printf("gmtime_r: %04d-%02d-%02d, day of year %d\n", utc.tm_year + 1900, utc.tm_mon + 1, utc.tm_mday,
         utc.tm_yday + 1);

  struct tm later = utc;
  later.tm_mday += 1; /* timegm normalizes: 30 February becomes 1 March */
  time_t next = timegm(&later);
  printf("timegm: %lld seconds later, %04d-%02d-%02d\n", (long long)(next - moment), later.tm_year + 1900,
         later.tm_mon + 1, later.tm_mday);

  /* The browser runtime has no time zone, so local time is UTC. */
  struct tm local;
  if (localtime_r(&moment, &local) != &local) return 1;
  printf("localtime_r matches gmtime_r: %d\n", local.tm_hour == utc.tm_hour && local.tm_mday == utc.tm_mday);
  return 0;
}
