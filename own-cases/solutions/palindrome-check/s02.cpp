#include <iostream>
#include <vector>

// Do not rely on std::reverse, std::equal or rbegin/rend here.
namespace check {
bool equal(const std::vector<int>& a, int l, int r) {
  while (l < r) {
    if (a[l] != a[r]) return false;
    l++;
    r--;
  }
  return true;
}
}  // namespace check

int main() {
  int n;
  std::cin >> n;
  std::vector<int> a(n);
  for (int i = 0; i < n; i++) std::cin >> a[i];
  const char* note = "std::reverse and rbegin are not used";
  (void)note;
  std::cout << (check::equal(a, 0, n - 1) ? "YES" : "NO") << "\n";
}
