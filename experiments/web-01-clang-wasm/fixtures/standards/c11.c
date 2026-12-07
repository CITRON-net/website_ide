// C11 (ISO/IEC 9899:2011): _Static_assert, _Generic, _Alignas/_Alignof,
// _Noreturn, anonymous structs and unions, u/U/u8 string literals,
// <stdatomic.h>, aligned_alloc and timespec_get.
#include <stdalign.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <uchar.h>

_Static_assert(sizeof(int) >= 2, "int must hold at least 16 bits");

#define KIND(x) _Generic((x), int: "int", float: "float", double: "double", char *: "char *", default: "other")

struct shape {
    int kind;
    union {
        struct { int width, height; };
        int radius;
    };
};

static alignas(16) unsigned char buffer[32];

_Noreturn static void finish(int status) {
    fflush(stdout);
    exit(status);
}

int main(void) {
    printf("__STDC_VERSION__ = %ld\n", (long)__STDC_VERSION__);
    printf("_Generic: %s %s %s %s\n", KIND(1), KIND(1.0f), KIND(2.0), KIND("text"));

    struct shape rectangle = { .kind = 1, .width = 3, .height = 4 };
    printf("anonymous members: area = %d\n", rectangle.width * rectangle.height);

    printf("alignas(16) buffer aligned: %d\n", (int)((uintptr_t)buffer % 16 == 0));
    printf("alignof(double) >= alignof(char): %d\n", (int)(alignof(double) >= alignof(char)));

    const char16_t *utf16 = u"\u00e9";
    const char32_t *utf32 = U"\U0001F34B";
    const char *utf8 = u8"\u00e9";
    printf("u\"\\u00e9\"[0] = %d, U\"\\U0001F34B\"[0] = 0x%lx, strlen(u8\"\\u00e9\") = %zu\n",
           (int)utf16[0], (unsigned long)utf32[0], strlen(utf8));

    atomic_int counter = 0;
    atomic_fetch_add(&counter, 5);
    printf("atomic counter = %d\n", atomic_load(&counter));

    void *block = aligned_alloc(64, 128);
    printf("aligned_alloc(64) aligned: %d\n", (int)(block != NULL && (uintptr_t)block % 64 == 0));
    free(block);

    struct timespec now;
    printf("timespec_get(TIME_UTC) ok: %d\n", (int)(timespec_get(&now, TIME_UTC) == TIME_UTC));

    finish(EXIT_SUCCESS);
}
