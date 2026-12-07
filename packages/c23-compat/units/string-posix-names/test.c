/* Test for unit "string-posix-names". SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
  char copy[16] = {0};
  char *end = memccpy(copy, "key=value", '=', sizeof copy);
  printf("memccpy stops after '=': \"%s\", returns the next byte: %d\n", copy, end == copy + 4);
  char other[4] = {0};
  printf("memccpy without the byte returns a null pointer: %d\n", memccpy(other, "abc", '=', 3) == nullptr);

  char *head = strndup("citron", 3);
  char *whole = strndup("citron", 100);
  char *empty = strndup("citron", 0);
  if (head == nullptr || whole == nullptr || empty == nullptr) return 1;
  printf("strndup: \"%s\" \"%s\" \"%s\"\n", head, whole, empty);
  free(head);
  free(whole);
  free(empty);
  return 0;
}
