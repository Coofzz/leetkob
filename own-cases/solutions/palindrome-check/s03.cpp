#include <algorithm>
#include <iostream>
#include <vector>
using namespace std;
#define MATCH_PREFIX(v, k) equal((v).begin(), (v).begin() + (k), (v).rbegin())

int main() {
  int n;
  cin >> n;
  vector<int> a(n);
  for (int& x : a) cin >> x;
  cout << (MATCH_PREFIX(a, n / 2) ? "YES" : "NO") << "\n";
}
