/* Test for unit "inttypes-binary" (C23 7.8.1).
 *
 * 1. Every macro is defined, and -Wformat agrees with its type: this file
 *    builds with -Wall -Werror, and each PRI macro below prints, and each SCN
 *    macro reads, an object of exactly its type.
 * 2. Each SCNb macro writes exactly the bytes of its type: a value between
 *    guard bytes shows how many a conversion changes.
 * 3. Round trip: the largest value of each type printed with PRIb and PRIB and
 *    read back with SCNb.
 *
 * The printing and reading are those of units "printf-c23" and "scanf-c23".
 * SPDX-License-Identifier: MIT-0 */
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

static int failures;
#define EXPECT(condition, ...)            \
  do {                                    \
    if (!(condition)) {                   \
      printf("FAIL line %d: ", __LINE__); \
      printf(__VA_ARGS__);                \
      printf("\n");                       \
      failures++;                         \
    }                                     \
  } while (0)

/* An object with guard bytes on both sides, to see how much a conversion
 * writes. */
typedef struct {
  unsigned char before[8];
  unsigned char value[8];
  unsigned char after[8];
} guarded;
static void fill(guarded *g) { memset(g, 0xA5, sizeof *g); }
static int written(const guarded *g) {
  int n = 0;
  for (int i = 0; i < 8; i++) n += g->value[i] != 0xA5;
  for (int i = 0; i < 8; i++) EXPECT(g->before[i] == 0xA5 && g->after[i] == 0xA5, "guard bytes changed");
  return n;
}

/* 3: print the largest value of a type in binary both ways, read it back. */
#define ROUND_TRIP(type, max, pri, prib, scn)                                                     \
  do {                                                                                            \
    char text[80], upper[80];                                                                     \
    snprintf(text, sizeof text, "%#" pri, (type)(max));                                           \
    snprintf(upper, sizeof upper, "%#" prib, (type)(max));                                        \
    type back = 0;                                                                                \
    int r = sscanf(text, "%" scn, &back);                                                         \
    EXPECT(r == 1 && back == (type)(max), "%s: read %d from %s", #scn, r, text);                  \
    EXPECT(upper[1] == 'B' && strcmp(text + 2, upper + 2) == 0, "%s: %s and %s", #prib, text, upper); \
    printf("%-14s %zu bits: %s\n", #type, strlen(text) - 2, text);                                \
  } while (0)

int main(void) {
  /* 1. Printing, with -Wformat checking each macro against its type. */
  printf("PRIb: [%" PRIb8 "] [%" PRIb16 "] [%" PRIb32 "] [%" PRIb64 "] [%" PRIbMAX "] [%#" PRIbPTR "]\n",
         (uint8_t)1, (uint16_t)2, (uint32_t)3, (uint64_t)4, (uintmax_t)5, (uintptr_t)6);
  printf("PRIb: [%" PRIbLEAST8 "] [%" PRIbLEAST16 "] [%" PRIbLEAST32 "] [%" PRIbLEAST64 "]\n",
         (uint_least8_t)1, (uint_least16_t)2, (uint_least32_t)3, (uint_least64_t)4);
  printf("PRIb: [%" PRIbFAST8 "] [%" PRIbFAST16 "] [%" PRIbFAST32 "] [%" PRIbFAST64 "]\n",
         (uint_fast8_t)1, (uint_fast16_t)2, (uint_fast32_t)3, (uint_fast64_t)4);
  printf("PRIB: [%#" PRIB8 "] [%#" PRIB16 "] [%#" PRIB32 "] [%#" PRIB64 "] [%#" PRIBMAX "] [%#" PRIBPTR "]\n",
         (uint8_t)1, (uint16_t)2, (uint32_t)3, (uint64_t)4, (uintmax_t)5, (uintptr_t)6);
  printf("PRIB: [%" PRIBLEAST8 "%" PRIBLEAST16 "%" PRIBLEAST32 "%" PRIBLEAST64 "] [%" PRIBFAST8
         "%" PRIBFAST16 "%" PRIBFAST32 "%" PRIBFAST64 "]\n",
         (uint_least8_t)1, (uint_least16_t)0, (uint_least32_t)1, (uint_least64_t)0, (uint_fast8_t)1,
         (uint_fast16_t)0, (uint_fast32_t)1, (uint_fast64_t)0);

  /* 1. Reading, with -Wformat checking each macro against its type. */
  uint8_t b8;
  uint16_t b16;
  uint32_t b32;
  uint64_t b64;
  uint_least8_t l8;
  uint_least16_t l16;
  uint_least32_t l32;
  uint_least64_t l64;
  uint_fast8_t f8;
  uint_fast16_t f16;
  uint_fast32_t f32;
  uint_fast64_t f64;
  uintmax_t bmax;
  uintptr_t bptr;
  int r = sscanf("1 10 11 100 101 110 111 1000 1001 1010 1011 1100 1101 1110",
                 "%" SCNb8 "%" SCNb16 "%" SCNb32 "%" SCNb64 "%" SCNbLEAST8 "%" SCNbLEAST16
                 "%" SCNbLEAST32 "%" SCNbLEAST64 "%" SCNbFAST8 "%" SCNbFAST16 "%" SCNbFAST32
                 "%" SCNbFAST64 "%" SCNbMAX "%" SCNbPTR,
                 &b8, &b16, &b32, &b64, &l8, &l16, &l32, &l64, &f8, &f16, &f32, &f64, &bmax, &bptr);
  printf("SCNb: %d: %d %d %" PRIu32 " %" PRIu64 " %d %d %" PRIuLEAST32 " %" PRIuLEAST64 " %d %d %" PRIuFAST32
         " %" PRIuFAST64 " %" PRIuMAX " %" PRIuPTR "\n",
         r, b8, b16, b32, b64, l8, l16, l32, l64, f8, f16, f32, f64, bmax, bptr);

  /* 2. The bytes each SCNb macro writes. */
  guarded g;
#define SCN(macro)                                                                \
  do {                                                                            \
    fill(&g);                                                                     \
    int rr = sscanf("11", "%" macro, (void *)g.value);                            \
    printf("%-11s \"%s\": %d, wrote %d bytes\n", #macro, macro, rr, written(&g)); \
  } while (0)
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wformat" /* the pointer is untyped on purpose */
  SCN(SCNb8);
  SCN(SCNb16);
  SCN(SCNb32);
  SCN(SCNb64);
  SCN(SCNbLEAST8);
  SCN(SCNbLEAST16);
  SCN(SCNbLEAST32);
  SCN(SCNbLEAST64);
  SCN(SCNbFAST8);
  SCN(SCNbFAST16);
  SCN(SCNbFAST32);
  SCN(SCNbFAST64);
  SCN(SCNbMAX);
  SCN(SCNbPTR);
#pragma GCC diagnostic pop
  EXPECT(written(&g) == (int)sizeof(uintptr_t), "SCNbPTR");

  /* 3. Round trips. */
  ROUND_TRIP(uint8_t, UINT8_MAX, PRIb8, PRIB8, SCNb8);
  ROUND_TRIP(uint16_t, UINT16_MAX, PRIb16, PRIB16, SCNb16);
  ROUND_TRIP(uint32_t, UINT32_MAX, PRIb32, PRIB32, SCNb32);
  ROUND_TRIP(uint64_t, UINT64_MAX, PRIb64, PRIB64, SCNb64);
  ROUND_TRIP(uint_least8_t, UINT_LEAST8_MAX, PRIbLEAST8, PRIBLEAST8, SCNbLEAST8);
  ROUND_TRIP(uint_least16_t, UINT_LEAST16_MAX, PRIbLEAST16, PRIBLEAST16, SCNbLEAST16);
  ROUND_TRIP(uint_least32_t, UINT_LEAST32_MAX, PRIbLEAST32, PRIBLEAST32, SCNbLEAST32);
  ROUND_TRIP(uint_least64_t, UINT_LEAST64_MAX, PRIbLEAST64, PRIBLEAST64, SCNbLEAST64);
  ROUND_TRIP(uint_fast8_t, UINT_FAST8_MAX, PRIbFAST8, PRIBFAST8, SCNbFAST8);
  ROUND_TRIP(uint_fast16_t, UINT_FAST16_MAX, PRIbFAST16, PRIBFAST16, SCNbFAST16);
  ROUND_TRIP(uint_fast32_t, UINT_FAST32_MAX, PRIbFAST32, PRIBFAST32, SCNbFAST32);
  ROUND_TRIP(uint_fast64_t, UINT_FAST64_MAX, PRIbFAST64, PRIBFAST64, SCNbFAST64);
  ROUND_TRIP(uintmax_t, UINTMAX_MAX, PRIbMAX, PRIBMAX, SCNbMAX);
  ROUND_TRIP(uintptr_t, UINTPTR_MAX, PRIbPTR, PRIBPTR, SCNbPTR);

  printf("%d failures\n", failures);
  return failures != 0;
}
