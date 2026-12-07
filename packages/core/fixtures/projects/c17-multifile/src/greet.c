#include <stdio.h>

#include "../include/greet.h"

void greet(const char *name) {
    printf("Bonjour, %s ! \xF0\x9F\x8D\x8B\n", name);
}
