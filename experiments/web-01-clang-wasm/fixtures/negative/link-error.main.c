#include <stdio.h>

#include "greet.h"

/* Declared but defined in no translation unit: the linker must reject it. */
int farewell(void);

int main(void) {
    printf("sum_squares(3) = %d\n", sum_squares(3));
    return farewell();
}
