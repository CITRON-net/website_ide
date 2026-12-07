/* Test for unit "call_once" (C23 7.24, described in 7.28.2.1): the
 * prototype, once_flag as a complete object type with ONCE_FLAG_INIT, and
 * each function run once per flag. <threads.h> declares the same names.
 * SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <stdlib.h>
#include <threads.h>

static_assert(_Generic(&call_once, void (*)(once_flag *, void (*)(void)): 1, default: 0),
              "void call_once(once_flag *flag, void (*func)(void))");
static_assert(sizeof(once_flag) > 0, "once_flag is a complete object type");
static once_flag table[3] = {ONCE_FLAG_INIT, ONCE_FLAG_INIT, ONCE_FLAG_INIT};
static struct { int id; once_flag flag; } member = {7, ONCE_FLAG_INIT};
static int table_runs;
static void count_table(void) { table_runs++; }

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
  for (int round = 0; round < 5; round++) {
    for (int i = 0; i < 3; i++) call_once(&table[i], count_table);
    call_once(&member.flag, count_table);
  }
  printf("four flags in an array and a structure, five rounds: %d runs\n", table_runs);
  return 0;
}
