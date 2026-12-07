#ifndef GREET_H
#define GREET_H

#include <stddef.h>

/* Writes "Bonjour, <name>!" into out and returns the formatted length. */
size_t format_greeting(char *out, size_t size, const char *name);

/* Returns 1*1 + 2*2 + ... + n*n. */
int sum_squares(int n);

#endif /* GREET_H */
