#include <cstdio>
#include <vector>

bool check_rec(const int* l, const int* r) {
  if (l >= r) return true;
  if (*l != *r) return false;
  return check_rec(l + 1, r - 1);
}

int main() {
  int n;
  if (std::scanf("%d", &n) != 1) return 0;
  std::vector<int> a(n);
  for (int i = 0; i < n; i++) std::scanf("%d", &a[i]);
  std::printf("%s\n", check_rec(a.data(), a.data() + n - 1) ? "YES" : "NO");
}
