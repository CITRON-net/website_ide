#include <stdio.h>

int main(void) {
    volatile unsigned long counter = 0;
    puts("starting an endless loop");
    fflush(stdout);
    for (;;) {
        ++counter;
    }
}
