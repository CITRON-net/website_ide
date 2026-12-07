#include <stdio.h>
#include <stdlib.h>

int main(void) {
    fputs("about to fail\n", stderr);
    exit(3);
}
