/* Citron fixture: two translation units and a header. « Bonjour, citron ! » */
#include <stdio.h>

#include "include/greet.h"

int main(void) {
    greet("monde");
    return 0;
}
