/* C23 signaling NaN macros and *_IS_IEC_60559 (5.2.5.3.3). Unit
 * "float-snan" of Klisson's C23 compatibility module.
 * SPDX-License-Identifier: MIT-0 */
#ifndef __KLISSON_C23COMPAT_FLOAT_SNAN_FLOAT
#define __KLISSON_C23COMPAT_FLOAT_SNAN_FLOAT
/* float, double and long double are the binary32, binary64 and binary128
 * formats of ISO/IEC 60559 on this target. This states their precision and
 * exponent range only, not conformance to Annex F (5.2.5.3.3). */
#define FLT_IS_IEC_60559 1
#define DBL_IS_IEC_60559 1
#define LDBL_IS_IEC_60559 1

/* Each type has signaling NaNs. Clang's builtins are constant expressions
 * of the right type, usable in static and constexpr initializers. */
#define FLT_SNAN (__builtin_nansf(""))
#define DBL_SNAN (__builtin_nans(""))
#define LDBL_SNAN (__builtin_nansl(""))
#endif
