#include <errno.h>
#include <stdio.h>
#include <string.h>

/* The runner gives the program no directories, so every path must fail. */
static void try_open(const char *path) {
    errno = 0;
    FILE *file = fopen(path, "r");
    if (file == NULL) {
        printf("blocked %s: %s\n", path, strerror(errno));
    } else {
        printf("OPENED %s\n", path);
        fclose(file);
    }
}

int main(void) {
    try_open("/etc/passwd");
    try_open("main.c");
    try_open("../secret.txt");
    return 0;
}
