#include "shape.hpp"

namespace klisson {

double total_area(const std::vector<Square>& squares) {
    double total = 0.0;
    for (const Square& square : squares) {
        total += square.side * square.side;
    }
    return total;
}

}  // namespace klisson
