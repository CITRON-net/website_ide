/* Test for unit "string-posix-names" (C23 7.26.2): memccpy and strndup are
 * declared in strict C23 with the C23 prototypes, as is strdup (which the C
 * library already declares). crosscheck.c compares their behaviour with
 * glibc. SPDX-License-Identifier: MIT-0 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static_assert(_Generic(&memccpy, void *(*)(void *, const void *, int, size_t): 1, default: 0),
              "void *memccpy(void * restrict s1, const void * restrict s2, int c, size_t n)");
static_assert(_Generic(&strndup, char *(*)(const char *, size_t): 1, default: 0),
              "char *strndup(const char *s, size_t size)");
static_assert(_Generic(&strdup, char *(*)(const char *): 1, default: 0), "char *strdup(const char *s)");

int main(void) {
  char copy[16] = {0};
  char *end = memccpy(copy, "key=value", '=', sizeof copy);
  printf("memccpy stops after '=': \"%s\", returns the next byte: %d\n", copy, end == copy + 4);
  char other[4] = {0};
  printf("memccpy without the byte returns a null pointer: %d\n", memccpy(other, "abc", '=', 3) == nullptr);

  char *head = strndup("klisson", 3);
  char *whole = strndup("klisson", 100);
  char *empty = strndup("klisson", 0);
  if (head == nullptr || whole == nullptr || empty == nullptr) return 1;
  printf("strndup: \"%s\" \"%s\" \"%s\"\n", head, whole, empty);
  free(head);
  free(whole);
  free(empty);
  return 0;
}
