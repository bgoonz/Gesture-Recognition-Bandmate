// Dynamic time warping between two resampled movements of the same length.

/**
 * Distance between two movements, allowing each point to line up with one up to `band` points
 * earlier or later (so a sign done a bit faster in the middle still matches). Returns the
 * root mean squared distance along the best alignment, in the same weighted units as the points.
 */
export function dtw(a: number[][], b: number[][], band = 3): number {
  if (a[0]?.length !== b[0]?.length) return Infinity; // one hand against two
  const n = a.length;
  const m = b.length;
  const INF = Infinity;
  let prev = new Float64Array(m + 1).fill(INF);
  let cur = new Float64Array(m + 1).fill(INF);
  const prevLen = new Float64Array(m + 1);
  const curLen = new Float64Array(m + 1);
  prev[0] = 0;
  const w = Math.max(band, Math.abs(n - m));
  for (let i = 1; i <= n; i++) {
    cur.fill(INF);
    const lo = Math.max(1, i - w);
    const hi = Math.min(m, i + w);
    for (let j = lo; j <= hi; j++) {
      const ai = a[i - 1];
      const bj = b[j - 1];
      let c = 0;
      for (let d = 0; d < ai.length; d++) c += (ai[d] - bj[d]) ** 2;
      // Pick the cheapest of the three predecessors (diagonal first, so ties stay on the diagonal).
      let best = prev[j - 1];
      let len = prevLen[j - 1];
      if (prev[j] < best) {
        best = prev[j];
        len = prevLen[j];
      }
      if (cur[j - 1] < best) {
        best = cur[j - 1];
        len = curLen[j - 1];
      }
      cur[j] = best + c;
      curLen[j] = len + 1;
    }
    [prev, cur] = [cur, prev];
    prevLen.set(curLen);
  }
  return Math.sqrt(prev[m] / Math.max(1, prevLen[m]));
}
