#pragma once

// This header deliberately has no final newline (allowed since C++11).

#include <vector>

namespace klisson {

struct Square {
    double side;
};

double total_area(const std::vector<Square>& squares);

}  // namespace klisson