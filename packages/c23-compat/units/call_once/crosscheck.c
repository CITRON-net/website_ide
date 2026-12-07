/* Cross-check for unit "call_once": each function runs exactly once per flag,
 * whatever the number of calls, with static and automatic flags and nested
 * calls on other flags, as with another C library's call_once (declared in
 * <threads.h> there). SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <stdlib.h>
#include <threads.h>

static int counts[4];
static once_flag flags[4] = {ONCE_FLAG_INIT, ONCE_FLAG_INIT, ONCE_FLAG_INIT, ONCE_FLAG_INIT};
static void first(void) { counts[0]++; }
static void second(void) { counts[1]++; call_once(&flags[2], first); }
static void third(void) { counts[2]++; call_once(&flags[3], second); }

int main(void) {
  for (int i = 0; i < 1000; i++) call_once(&flags[0], first);
  printf("after 1000 calls: %d %d %d %d\n", counts[0], counts[1], counts[2], counts[3]);
  call_once(&flags[1], third);
  call_once(&flags[1], third);
  printf("nested: %d %d %d %d\n", counts[0], counts[1], counts[2], counts[3]);
  int local_runs = 0;
  for (int round = 0; round < 3; round++) {
    once_flag local = ONCE_FLAG_INIT;
    counts[0] = 0;
    call_once(&local, first);
    call_once(&local, first);
    local_runs += counts[0];
  }
  printf("a fresh automatic flag runs again: %d\n", local_runs);
  return 0;
}
