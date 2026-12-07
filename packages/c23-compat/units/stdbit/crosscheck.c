/* Cross-check for unit "stdbit": the same results as another C library's
 * <stdbit.h>, for boundary values and 20000 pseudo-random values per type.
 *
 * Covers every typed function for unsigned char, short, int and long long,
 * and every type-generic function for those types and unsigned _BitInt(8, 16,
 * 32, 64), including the type of each generic result. unsigned long is left
 * out because its width differs between the WebAssembly and native targets;
 * test.c checks it. Each line is a hash of all results of one family, so a
 * difference names the family and type. SPDX-License-Identifier: MIT-0 */
#include <stdbit.h>
#include <stdint.h>
#include <stdio.h>

static uint64_t state = 0x243F6A8885A308D3u;
static uint64_t next_random(void) { /* splitmix64 */
  uint64_t z = (state += 0x9E3779B97F4A7C15u);
  z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9u;
  z = (z ^ (z >> 27)) * 0x94D049BB133111EBu;
  return z ^ (z >> 31);
}

/* FNV-1a over the decimal results, so the hash does not depend on byte order. */
static uint64_t hash;
static void add(unsigned long long value) {
  char text[24];
  int length = snprintf(text, sizeof text, "%llu,", value);
  for (int i = 0; i < length; i++) hash = (hash ^ (unsigned char)text[i]) * 0x100000001B3u;
}

#define TYPE_NAME(x)                                                          \
  _Generic((x),                                                               \
      bool: "bool",                                                           \
      unsigned char: "unsigned char",                                         \
      unsigned short: "unsigned short",                                       \
      unsigned int: "unsigned int",                                           \
      unsigned long long: "unsigned long long",                               \
      unsigned _BitInt(8): "unsigned _BitInt(8)",                             \
      unsigned _BitInt(16): "unsigned _BitInt(16)",                           \
      unsigned _BitInt(32): "unsigned _BitInt(32)",                           \
      unsigned _BitInt(64): "unsigned _BitInt(64)",                           \
      default: "other")

/* Values for a type of `width` bits: edges, powers of two and their
 * neighbours, then pseudo-random values. */
static size_t make_values(unsigned width, uint64_t *values) {
  uint64_t max = width == 64 ? UINT64_MAX : (UINT64_C(1) << width) - 1;
  size_t count = 0;
  values[count++] = 0;
  values[count++] = max;
  values[count++] = max - 1;
  values[count++] = max >> 1;
  for (unsigned bit = 0; bit < width; bit++) {
    uint64_t power = UINT64_C(1) << bit;
    values[count++] = power;
    values[count++] = (power - 1) & max;
    values[count++] = (power + 1) & max;
    values[count++] = ~power & max;
  }
  for (int i = 0; i < 20000; i++) values[count++] = next_random() & max;
  return count;
}

static uint64_t values[20000 + 4 + 4 * 64];

/* One family for one type: typed function, generic function, generic result type. */
#define FAMILY(T, suffix, name)                                               \
  do {                                                                        \
    hash = 0xCBF29CE484222325u;                                               \
    for (size_t i = 0; i < count; i++) {                                      \
      T v = (T)values[i];                                                     \
      add((unsigned long long)stdc_##name##_##suffix(v));                     \
      add((unsigned long long)stdc_##name(v));                                \
    }                                                                         \
    printf("%-22s %-20s %016llx %s\n", #T, #name, (unsigned long long)hash,   \
           TYPE_NAME(stdc_##name((T)1)));                                     \
  } while (0)

#define GENERIC(T, name)                                                      \
  do {                                                                        \
    hash = 0xCBF29CE484222325u;                                               \
    for (size_t i = 0; i < count; i++) add((unsigned long long)stdc_##name((T)values[i])); \
    printf("%-22s %-20s %016llx %s\n", #T, #name, (unsigned long long)hash,   \
           TYPE_NAME(stdc_##name((T)1)));                                     \
  } while (0)

#define ALL(F, ...)                                                           \
  F(__VA_ARGS__, leading_zeros);                                              \
  F(__VA_ARGS__, leading_ones);                                               \
  F(__VA_ARGS__, trailing_zeros);                                             \
  F(__VA_ARGS__, trailing_ones);                                              \
  F(__VA_ARGS__, first_leading_zero);                                         \
  F(__VA_ARGS__, first_leading_one);                                          \
  F(__VA_ARGS__, first_trailing_zero);                                        \
  F(__VA_ARGS__, first_trailing_one);                                         \
  F(__VA_ARGS__, count_zeros);                                                \
  F(__VA_ARGS__, count_ones);                                                 \
  F(__VA_ARGS__, has_single_bit);                                             \
  F(__VA_ARGS__, bit_width);                                                  \
  F(__VA_ARGS__, bit_floor);                                                  \
  F(__VA_ARGS__, bit_ceil)

typedef unsigned _BitInt(8) u8bit;
typedef unsigned _BitInt(16) u16bit;
typedef unsigned _BitInt(32) u32bit;
typedef unsigned _BitInt(64) u64bit;

int main(void) {
  size_t count;
  count = make_values(8, values);
  ALL(FAMILY, unsigned char, uc);
  ALL(GENERIC, u8bit);
  count = make_values(16, values);
  ALL(FAMILY, unsigned short, us);
  ALL(GENERIC, u16bit);
  count = make_values(32, values);
  ALL(FAMILY, unsigned int, ui);
  ALL(GENERIC, u32bit);
  count = make_values(64, values);
  ALL(FAMILY, unsigned long long, ull);
  ALL(GENERIC, u64bit);
  printf("endian macros differ %d, native is big %d, native is little %d\n", __STDC_ENDIAN_LITTLE__ != __STDC_ENDIAN_BIG__,
         __STDC_ENDIAN_NATIVE__ == __STDC_ENDIAN_BIG__, __STDC_ENDIAN_NATIVE__ == __STDC_ENDIAN_LITTLE__);
  printf("__STDC_VERSION_STDBIT_H__ %ld\n", (long)__STDC_VERSION_STDBIT_H__);
  return 0;
}
