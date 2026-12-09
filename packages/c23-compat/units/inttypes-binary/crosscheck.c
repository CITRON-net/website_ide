/* Cross-check for unit "inttypes-binary": every PRIb, PRIB and SCNb macro
 * prints and reads a value of its type as another C library does. The values
 * fit the minimum width of each type (7.22.2), so the output is the same on
 * every target although the macros' text and the types' widths differ.
 * SPDX-License-Identifier: MIT-0 */
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

/* Print a value both ways and read each text back. */
#define CHECK(type, value, pri, prib, scn)                                             \
  do {                                                                                 \
    char text[80], upper[80];                                                          \
    snprintf(text, sizeof text, "%#" pri, (type)(value));                              \
    snprintf(upper, sizeof upper, "%#" prib, (type)(value));                           \
    type back = 0, back_upper = 0;                                                     \
    int r = sscanf(text, "%" scn, &back);                                              \
    int r_upper = sscanf(upper, "%" scn, &back_upper);                                 \
    printf("%-14s %s %s %d %d %d %d\n", #type, text, upper, r, back == (type)(value),  \
           r_upper, back_upper == (type)(value));                                      \
  } while (0)

int main(void) {
  CHECK(uint8_t, 0xA5u, PRIb8, PRIB8, SCNb8);
  CHECK(uint16_t, 0xBEEFu, PRIb16, PRIB16, SCNb16);
  CHECK(uint32_t, 0xDEADBEEFu, PRIb32, PRIB32, SCNb32);
  CHECK(uint64_t, 0xFEEDFACECAFEBEEFull, PRIb64, PRIB64, SCNb64);
  CHECK(uint_least8_t, 0x81u, PRIbLEAST8, PRIBLEAST8, SCNbLEAST8);
  CHECK(uint_least16_t, 0x8001u, PRIbLEAST16, PRIBLEAST16, SCNbLEAST16);
  CHECK(uint_least32_t, 0x80000001u, PRIbLEAST32, PRIBLEAST32, SCNbLEAST32);
  CHECK(uint_least64_t, 0x8000000000000001ull, PRIbLEAST64, PRIBLEAST64, SCNbLEAST64);
  CHECK(uint_fast8_t, UINT8_MAX, PRIbFAST8, PRIBFAST8, SCNbFAST8);
  CHECK(uint_fast16_t, UINT16_MAX, PRIbFAST16, PRIBFAST16, SCNbFAST16);
  CHECK(uint_fast32_t, UINT32_MAX, PRIbFAST32, PRIBFAST32, SCNbFAST32);
  CHECK(uint_fast64_t, UINT64_MAX, PRIbFAST64, PRIBFAST64, SCNbFAST64);
  CHECK(uintmax_t, UINT64_MAX, PRIbMAX, PRIBMAX, SCNbMAX);
  CHECK(uintptr_t, 0xFFFFu, PRIbPTR, PRIBPTR, SCNbPTR);
  CHECK(uint8_t, 0, PRIb8, PRIB8, SCNb8);
  CHECK(uintmax_t, 0, PRIbMAX, PRIBMAX, SCNbMAX);
  return 0;
}
