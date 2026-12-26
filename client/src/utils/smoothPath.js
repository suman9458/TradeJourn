/**
 * Utility functions for generating smooth cubic Bezier SVG paths for line & area charts.
 */

/**
 * Converts array of point objects [{x, y}, ...] into a monotone cubic Hermite SVG path string
 * so curves stay silky smooth without overshooting above peaks or dipping below valleys.
 * @param {Array<{x: number, y: number}>} points - Coordinates array.
 * @param {number} [tension=0.22] - Smoothing control (>0 smooth monotone curve, 0 linear straight).
 * @returns {string} SVG Path 'd' attribute string.
 */
export const createSmoothPathD = (points, tension = 0.22) => {
  if (!points || points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  if (points.length === 2 || tension <= 0) {
    return `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)} ` +
      points.slice(1).map(p => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  }

  const n = points.length;
  const dx = new Array(n - 1);
  const secant = new Array(n - 1);

  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    secant[i] = Math.abs(dx[i]) > 1e-6 ? (points[i + 1].y - points[i].y) / dx[i] : 0;
  }

  const tangents = new Array(n);
  tangents[0] = secant[0];
  tangents[n - 1] = secant[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (secant[i - 1] * secant[i] <= 0) {
      tangents[i] = 0;
    } else {
      tangents[i] = (secant[i - 1] + secant[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity clamp guarantees control points stay bounded between adjacent Y values
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(secant[i]) < 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / secant[i];
      const b = tangents[i + 1] / secant[i];
      const h = Math.hypot(a, b);
      if (h > 3) {
        const clampScale = 3 / h;
        tangents[i] = clampScale * a * secant[i];
        tangents[i + 1] = clampScale * b * secant[i];
      }
    }
  }

  let path = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const p1 = points[i];
    const p2 = points[i + 1];
    const thirdDx = dx[i] / 3;
    const cp1x = p1.x + thirdDx;
    const cp1y = p1.y + tangents[i] * thirdDx;
    const cp2x = p2.x - thirdDx;
    const cp2y = p2.y - tangents[i + 1] * thirdDx;

    path += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }

  return path;
};

/**
 * Generates smooth filled area path under the curve ending at zeroY baseline.
 * @param {Array<{x: number, y: number}>} points - Coordinates array.
 * @param {number} zeroY - Y coordinate of baseline.
 * @param {number} [tension=0.22] - Smoothing tension.
 * @returns {string} SVG Path 'd' attribute string.
 */
export const createSmoothAreaPathD = (points, zeroY, tension = 0.22) => {
  if (!points || points.length === 0) return '';
  const linePath = createSmoothPathD(points, tension);
  const firstX = points[0].x.toFixed(1);
  const lastX = points[points.length - 1].x.toFixed(1);
  const zY = zeroY.toFixed(1);

  return `${linePath} L ${lastX},${zY} L ${firstX},${zY} Z`;
};
