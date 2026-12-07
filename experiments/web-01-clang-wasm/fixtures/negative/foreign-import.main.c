#include <stdio.h>

/* Asks the host for a function outside WASI. The runner provides none, so the
   program must fail to instantiate rather than reach any host API. */
__attribute__((import_module("env"), import_name("host_secret")))
int host_secret(void);

int main(void) {
    printf("host_secret() = %d\n", host_secret());
    return 0;
}
