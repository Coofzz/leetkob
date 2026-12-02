#include <iostream>
#include <vector>

int main() {
  int n;
  std::cin >> n;
  std::vector<int> a(n);
  for (int i = 0; i < n; i++) std::cin >> a[i];
  std::vector<int> rev(n);
  for (int i = 0; i < n; i++) rev[i] = a[n - 1 - i];
  bool ok = true;
  for (int i = 0; i < n; i++) {
    if (a[i] != rev[i]) ok = false;
  }
  std::cout << (ok ? "YES" : "NO") << "\n";
}
