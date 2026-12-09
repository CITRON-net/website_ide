/* Cross-check for unit "math-minmax": the 24 functions give the same results
 * as another C library's on every pair of special values (signed zeros,
 * infinities, quiet and signaling NaNs) and on 20 000 random pairs. A NaN
 * result is printed as "nan", since C leaves its sign and payload open, and
 * long double is only given double values, since its format differs between
 * targets. SPDX-License-Identifier: MIT-0 */
#include <math.h>
#include <stdint.h>
#include <stdio.h>

static void show(double v) {
  if (isnan(v)) printf(" nan");
  else printf(" %a", v);
}

#define ALL(x, y, S)                                                                      \
  do {                                                                                          \
    show(fmaximum##S(x, y));                                                                    \
    show(fminimum##S(x, y));                                                                    \
    show(fmaximum_mag##S(x, y));                                                                \
    show(fminimum_mag##S(x, y));                                                                \
    show(fmaximum_num##S(x, y));                                                                \
    show(fminimum_num##S(x, y));                                                                \
    show(fmaximum_mag_num##S(x, y));                                                            \
    show(fminimum_mag_num##S(x, y));                                                            \
  } while (0)

/* One function per type keeps each function small. */
static void all_d(double x, double y) { ALL(x, y, ); }
static void all_f(float x, float y) { ALL(x, y, f); }
static void all_l(long double x, long double y) { ALL(x, y, l); }

static uint64_t state = 0x243F6A8885A308D3u;
static uint64_t next_random(void) {
  state ^= state << 13;
  state ^= state >> 7;
  state ^= state << 17;
  return state;
}

int main(void) {
  double d[] = {-INFINITY, -2, -1.5, -0.0, 0.0, 1.5, 2, INFINITY, NAN, __builtin_nans("")};
  float f[] = {-INFINITY, -2, -1.5f, -0.0f, 0.0f, 1.5f, 2, INFINITY, NAN, __builtin_nansf("")};
  long double l[] = {-INFINITY, -2, -1.5L, -0.0L, 0.0L, 1.5L, 2, INFINITY, NAN, __builtin_nansl("")};
  for (int i = 0; i < 10; i++) {
    for (int j = 0; j < 10; j++) {
      printf("%d %d:", i, j);
      all_d(d[i], d[j]);
      all_f(f[i], f[j]);
      all_l(l[i], l[j]);
      printf("\n");
    }
  }
  for (int n = 0; n < 20000; n++) {
    uint64_t r = next_random(), s = next_random();
    double x = ldexp((double)(r >> 11), (int)(r % 64) - 60);
    double y = s % 3 == 0 ? -x : ldexp((double)(s >> 11), (int)(s % 64) - 60);
    if (r & 0x100) x = -x;
    printf("%a %a:", x, y);
    all_d(x, y);
    all_f((float)x, (float)y);
    all_l(x, y);
    printf("\n");
  }
  return 0;
}
