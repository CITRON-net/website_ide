/* Cross-check for unit "math-rounding": roundeven, fromfp, ufromfp, fromfpx
 * and ufromfpx give the same values as another C library's for every
 * direction, on table values and 20 000 random ones per type. Only results
 * C23 and older libraries agree on are compared: fromfp returned intmax_t
 * before C23 (glibc 2.39 still does), so the values are printed as long
 * double, widths stay within 64 bits, and out-of-range cases (a domain
 * error, whose result glibc leaves unspecified) are only counted. long double
 * is only given double values, since its format differs between targets.
 * SPDX-License-Identifier: MIT-0 */
#include <float.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>

static const int directions[] = {FP_INT_UPWARD, FP_INT_DOWNWARD, FP_INT_TOWARDZERO,
                                 FP_INT_TONEARESTFROMZERO, FP_INT_TONEAREST};

static uint64_t state = 0x243F6A8885A308D3u;
static uint64_t next_random(void) {
  state ^= state << 13;
  state ^= state >> 7;
  state ^= state << 17;
  return state;
}

/* The C17 rounding of each direction, to decide what is in range. */
static double rounded(double x, int d) {
  switch (d) {
  case 0: return ceil(x);
  case 1: return floor(x);
  case 2: return trunc(x);
  case 3: return round(x);
  default: return x - remainder(x, 1.0); /* nearest, ties to even */
  }
}

static int skipped;

/* One value: roundeven of each type, then the four functions in every
 * direction for one width. The sign of zero is not compared, since glibc
 * returned an integer. */
static void check(double x, unsigned width) {
  printf("%a w%u: %a %a %a |", x, width, roundeven(x), (double)roundevenf((float)x),
         (double)roundevenl((long double)x));
  for (int d = 0; d < 5; d++) {
    double r = rounded(x, directions[d]);
    double top = ldexp(1, (int)width - 1);
    if (r >= -top && r < top) {
      printf(" %.0Lf %.0Lf %.0Lf", (long double)fromfp(x, directions[d], width) + 0,
             (long double)fromfpx(x, directions[d], width) + 0,
             (long double)fromfpl((long double)x, directions[d], width) + 0);
    } else {
      printf(" -");
      skipped++;
    }
    if (r >= 0 && r < 2 * top) {
      printf(" %.0Lf %.0Lf", (long double)ufromfp(x, directions[d], width) + 0,
             (long double)ufromfpx(x, directions[d], width) + 0);
    } else {
      printf(" -");
      skipped++;
    }
    float xf = (float)x;
    double rf = rounded(xf, directions[d]);
    if (rf >= -top && rf < top)
      printf(" %.0Lf", (long double)fromfpf(xf, directions[d], width) + 0);
    else
      printf(" -");
  }
  printf("\n");
}

int main(void) {
  static const double table[] = {0.5, 1.5, 2.5, -0.5, -2.5, 3.7, -3.7, 127.5, -128.5, 255.5,
                                 0x1p52 + 1, 0x1.fffffffffffffp51, -0x1p62, 0x1p63, 1e18};
  static const unsigned widths[] = {1, 8, 16, 32, 53, 63, 64};
  for (size_t i = 0; i < sizeof table / sizeof table[0]; i++)
    for (size_t k = 0; k < sizeof widths / sizeof widths[0]; k++) check(table[i], widths[k]);
  for (int n = 0; n < 20000; n++) {
    uint64_t r = next_random();
    int exponent = (int)(r % 72) - 6;
    double x = ldexp((double)(r >> 11), exponent - 53);
    if (r & 0x400) x = trunc(x) + 0.5;
    if (r & 0x200) x = -x;
    check(x, 1 + (unsigned)(next_random() % 64));
  }
  printf("%d out-of-range cases skipped\n", skipped);
  return 0;
}
