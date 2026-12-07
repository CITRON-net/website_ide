/* SPDX-License-Identifier: MIT-0 */
#include <stdlib.h>

/* Programs run on a single thread (wasm32-wasip1), so the flag only records
 * the first call. It is set before func runs: a call from inside func, which
 * C23 leaves undefined, returns instead of recursing forever. */
void call_once(once_flag *flag, void (*func)(void)) {
  if (*flag != ONCE_FLAG_INIT) return;
  *flag = ONCE_FLAG_INIT + 1;
  func();
}
