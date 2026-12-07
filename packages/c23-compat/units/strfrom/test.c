/* Test for unit "strfrom". Linked with -lc-printscan-long-double for strfroml.
 * SPDX-License-Identifier: MIT-0 */
#include <errno.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

static void show(const char *format, double value) {
  char text[64];
  int length = strfromd(text, sizeof text, format, value);
  printf("strfromd(\"%s\", %g) = \"%s\" (%d)\n", format, value, text, length);
}

int main(void) {
  show("%.2f", 1.5);
  show("%g", 1e20);
  show("%.3e", 12345.678);
  show("%a", 1.0);
  show("%A", 0.5);
  show("%.0f", 2.5);
  show("%F", INFINITY);
  show("%G", 0.0001);
  show("%.f", 7.25);

  char small[4];
  int needed = strfromd(small, sizeof small, "%f", 3.14159);
  printf("truncated to \"%s\", needs %d characters\n", small, needed);
  printf("size only: %d\n", strfromd(nullptr, 0, "%.1f", 99.5));

  char text[64];
  printf("strfromf(\"%%.9g\", 0.1f) = \"%s\"\n", (strfromf(text, sizeof text, "%.9g", 0.1f), text));
  printf("strfroml(\"%%.25f\", 0.1L) = \"%s\"\n", (strfroml(text, sizeof text, "%.25f", 0.1L), text));
  printf("strfromd(\"%%.25f\", 0.1)  = \"%s\"\n", (strfromd(text, sizeof text, "%.25f", 0.1), text));

  const char *invalid[] = {"%d", "%5.2f", "x%f", "%f ", "%", "%.*f", "%Lf", "%-f", ""};
  for (size_t i = 0; i < sizeof invalid / sizeof invalid[0]; i++) {
    errno = 0;
    text[0] = 'X';
    int result = strfromd(text, sizeof text, invalid[i], 1.0);
    printf("invalid \"%s\": %d, errno EINVAL %d, empty %d\n", invalid[i], result, errno == EINVAL, text[0] == '\0');
  }
  return 0;
}
