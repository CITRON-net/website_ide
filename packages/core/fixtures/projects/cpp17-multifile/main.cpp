// Klisson fixture: C++17 with a header, a second translation unit and std::vector.
// Ce fichier commence par une marque d'ordre des octets (BOM) UTF-8.
#include <iostream>
#include <vector>

#include "shapes/shape.hpp"

int main() {
    const std::vector<klisson::Square> squares{{1.5}, {2.0}};
    std::cout << "Total area: " << klisson::total_area(squares) << '\n';
    return 0;
}
