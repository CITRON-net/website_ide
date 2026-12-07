/* Test for unit "call_once". <threads.h> declares the same names.
 * SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <stdlib.h>
#include <threads.h>

static int setups;
static once_flag setup_flag = ONCE_FLAG_INIT;
static void setup(void) {
  setups++;
  call_once(&setup_flag, setup); /* undefined in C23; must not recurse */
}

static int others;
static void other(void) { others++; }

int main(void) {
  for (int i = 0; i < 3; i++) call_once(&setup_flag, setup);
  once_flag local = ONCE_FLAG_INIT;
  call_once(&local, other);
  call_once(&local, other);
  printf("setup ran %d time(s), other ran %d time(s)\n", setups, others);
  return 0;
}
