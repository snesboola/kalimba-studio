/** Edit-distance alignment of expected vs heard note sequences. */
export function alignSequences(expected: number[], heard: number[]) {
  const n = expected.length;
  const m = heard.length;
  const cost = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      cost[i][j] = Math.min(cost[i - 1][j] + 1, cost[i][j - 1] + 1, cost[i - 1][j - 1] + (expected[i - 1] === heard[j - 1] ? 0 : 1));
  let i = n;
  let j = m;
  let matches = 0;
  let substitutions = 0;
  let missing = 0;
  let extra = 0;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (expected[i - 1] === heard[j - 1] ? 0 : 1)) {
      if (expected[i - 1] === heard[j - 1]) matches++;
      else substitutions++;
      i--;
      j--;
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) {
      missing++;
      i--;
    } else {
      extra++;
      j--;
    }
  }
  return { matches, substitutions, missing, extra };
}
