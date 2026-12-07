/* C89/C90 (ISO/IEC 9899:1990): block comments only, declarations at the
   start of each block, no inline, no long long, no // comments. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

struct point {
    int x;
    int y;
};

static int add(int a, int b)
{
    return a + b;
}

static int compare_ints(const void *left, const void *right)
{
    int a = *(const int *)left;
    int b = *(const int *)right;
    return (a > b) - (a < b);
}

int main(void)
{
    struct point p;
    char text[32];
    int values[5];
    int i;
    int total;

    p.x = 3;
    p.y = 4;
    values[0] = 9;
    values[1] = 1;
    values[2] = 16;
    values[3] = 4;
    values[4] = 0;
    qsort(values, 5, sizeof values[0], compare_ints);
    total = 0;
    for (i = 0; i < 5; ++i) {
        total = add(total, values[i]);
    }
    sprintf(text, "(%d, %d)", p.x, p.y);

#ifdef __STDC_VERSION__
    printf("__STDC_VERSION__ = %ld\n", (long)__STDC_VERSION__);
#else
    printf("__STDC_VERSION__ is not defined\n");
#endif
    printf("point = %s, strlen = %lu\n", text, (unsigned long)strlen(text));
    printf("sorted = %d %d %d %d %d, total = %d\n",
           values[0], values[1], values[2], values[3], values[4], total);
    return EXIT_SUCCESS;
}
