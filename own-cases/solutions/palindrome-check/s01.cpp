#include <algorithm>
#include <iostream>
#include <vector>

int main() {
  int n;
  std::cin >> n;
  std::vector<int> a(n);
  for (int i = 0; i < n; i++) std::cin >> a[i];
  std::vector<int> b = a;
  std::reverse(b.begin(), b.end());
  std::cout << (a == b ? "YES" : "NO") << "\n";
}
