// C23 (ISO/IEC 9899:2024): bool/true/false/nullptr/static_assert/alignas
// keywords, constexpr, typeof, auto, attributes, binary literals, digit
// separators, _BitInt, enums with a fixed type, empty initializers, #embed,
// #elifdef, <stdckdint.h> and unreachable().
#include <limits.h>
#include <stdckdint.h>
#include <stddef.h>
#include <stdio.h>

static_assert(__STDC_VERSION__ >= 202311L);

enum level : unsigned char { low = 1, high = 200 };

constexpr int answer = 42;

[[nodiscard]] static int twice(int x) { return 2 * x; }

static const char *name(enum level value) {
    switch (value) {
    case low:
        return "low";
    case high:
        return "high";
    }
    unreachable();
}

static const unsigned char embedded[] = {
#embed "c23-data.h"
};

#ifdef CITRON_NOT_DEFINED
#define PREPROCESSOR "#ifdef"
#elifdef __STDC_VERSION__
#define PREPROCESSOR "#elifdef"
#endif

int main(void) {
    printf("__STDC_VERSION__ = %ld\n", (long)__STDC_VERSION__);

    bool flag = true;
    int *nothing = nullptr;
    auto million = 1'000'000;
    typeof(answer) copy = answer;
    unsigned _BitInt(24) wide = 0xFFFFFFuwb;
    int bits = 0b1010'1010;
    struct { int a[3]; } zeroed = {};

    printf("bool keyword: flag=%d, _Generic(true) is %s\n", flag,
           _Generic(true, bool: "bool", int: "int", default: "other"));
    printf("nullptr: %d, auto: %d, typeof/constexpr: %d\n", nothing == nullptr, million, copy);
    printf("binary literal: %d, _BitInt(24) max: %lu, empty init: %d\n", bits,
           (unsigned long)wide, zeroed.a[0] + zeroed.a[1] + zeroed.a[2]);
    printf("enum : unsigned char -> sizeof = %zu, %s/%s\n", sizeof(enum level), name(low), name(high));
    printf("[[nodiscard]] twice(21) = %d\n", twice(21));

    int sum = 0;
    bool overflow = ckd_add(&sum, INT_MAX, 1);
    printf("ckd_add(INT_MAX, 1) overflow = %d\n", overflow);

    printf("#embed: %zu bytes, starts with %c%c%c\n", sizeof embedded, embedded[0], embedded[1],
           embedded[2]);
    printf("preprocessor: %s\n", PREPROCESSOR);
    return 0;
}
