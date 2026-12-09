/*
 * WEB-07 sample: reads whole numbers from standard input, one per line, and
 * prints their sum on standard output. A line that is not a number is
 * reported on standard error and skipped. Exits with 1 if any line was
 * skipped, 0 otherwise.
 *
 * SPDX-License-Identifier: MIT-0
 */
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char line[128];
    long long sum = 0;
    int count = 0;
    int skipped = 0;
    int number = 0;

    while (fgets(line, sizeof line, stdin) != NULL) {
        number += 1;
        line[strcspn(line, "\r\n")] = '\0';
        char *end;
        errno = 0;
        long value = strtol(line, &end, 10);
        if (end == line || *end != '\0' || errno != 0) {
            fprintf(stderr, "line %d: not a whole number: \"%s\"\n", number, line);
            skipped += 1;
            continue;
        }
        sum += value;
        count += 1;
        printf("%d: %ld\n", number, value);
    }

    printf("Sum of %d numbers: %lld\n", count, sum);
    return skipped > 0 ? 1 : 0;
}
