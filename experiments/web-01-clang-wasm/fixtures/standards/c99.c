// C99 (ISO/IEC 9899:1999): // comments, mixed declarations, for-loop
// declarations, bool, long long, <stdint.h>, designated initializers,
// compound literals, variable-length arrays, flexible array members,
// inline, restrict, __func__, snprintf and hexadecimal floating constants.
#include <inttypes.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

struct bag {
    size_t count;
    int items[];
};

static inline int square(int x) { return x * x; }

static void copy(size_t n, int *restrict dst, const int *restrict src) {
    for (size_t i = 0; i < n; ++i) dst[i] = src[i];
}

static int sum(int n, const int values[n]) {
    int total = 0;
    for (int i = 0; i < n; ++i) total += values[i];
    return total;
}

int main(void) {
    printf("__STDC_VERSION__ = %ld\n", (long)__STDC_VERSION__);

    bool ok = true;
    long long big = 9007199254740993LL;
    int64_t exact = INT64_C(-42);
    struct { int x, y; } p = { .y = 2, .x = 1 };
    int *literal = (int[]){ 10, 20, 30 };

    int n = 4;
    int squares[n];
    for (int i = 0; i < n; ++i) squares[i] = square(i + 1);

    struct bag *bag = malloc(sizeof *bag + (size_t)n * sizeof bag->items[0]);
    if (bag == NULL) return 1;
    bag->count = (size_t)n;
    copy(bag->count, bag->items, squares);

    char line[16];
    int needed = snprintf(line, sizeof line, "%s", "a string longer than the buffer");

    printf("%s: ok=%d big=%lld exact=%" PRId64 "\n", __func__, ok, big, exact);
    printf("p=(%d,%d) literal[2]=%d sum=%d bag[3]=%d\n", p.x, p.y, literal[2],
           sum(n, squares), bag->items[3]);
    printf("snprintf needed %d, kept \"%s\", sizeof(int64_t)=%zu\n", needed, line, sizeof(int64_t));
    printf("0x1.8p1 = %g\n", 0x1.8p1);
    free(bag);
    return 0;
}
