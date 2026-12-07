#include "greet.h"

#include <stdio.h>

size_t format_greeting(char *out, size_t size, const char *name) {
    int written = snprintf(out, size, "Bonjour, %s!", name);
    return written < 0 ? 0 : (size_t)written;
}

int sum_squares(int n) {
    int total = 0;
    for (int i = 1; i <= n; ++i) {
        total += i * i;
    }
    return total;
}
