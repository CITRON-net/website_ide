#include <stdio.h>

#include "greet.h"

/* Fails the build if the compiler is not in C17 mode. */
_Static_assert(__STDC_VERSION__ == 201710L, "expected -std=c17");

#define TYPE_NAME(x) _Generic((x), int: "int", double: "double", default: "other")

int main(void) {
    char buffer[32];
    size_t length = format_greeting(buffer, sizeof buffer, "Citron");

    puts(buffer);
    printf("length = %zu\n", length);
    printf("sum_squares(10) = %d\n", sum_squares(10));
    printf("TYPE_NAME(1.5) = %s\n", TYPE_NAME(1.5));
    printf("__STDC_VERSION__ = %ld\n", (long)__STDC_VERSION__);
    return 0;
}
