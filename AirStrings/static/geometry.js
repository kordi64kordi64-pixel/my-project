/* Pure geometry helpers, also testable in Node. Coordinate space is [0,1]. */
(function (root) {
  'use strict';
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const cross = (a, b) => a.x * b.y - a.y * b.x;
  const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  function lineIntersection(a, b, c, d) {
    const r = sub(b, a), s = sub(d, c);
    const denom = cross(r, s);
    if (Math.abs(denom) < 1e-7) return null;
    const delta = sub(c, a);
    const t = cross(delta, s) / denom;
    const u = cross(delta, r) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
      return { x: a.x + r.x * t, y: a.y + r.y * t, t, u };
    }
    return null;
  }

  function pointSegmentDistance(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 1e-9) return dist(p, a);
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / d2, 0, 1);
    return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
  }

  function isPinched(lm, prev = false) {
    if (!lm || lm.length < 21) return false;
    const wrist = lm[0], indexBase = lm[5], pinkyBase = lm[17];
    // A 2D image scale estimate that works independently of camera distance.
    const palm = Math.max(0.015, (dist(wrist, indexBase) + dist(wrist, pinkyBase)) / 2);
    const ratio = dist(lm[4], lm[8]) / palm;
    return ratio < (prev ? 0.59 : 0.43); // hysteresis
  }

  const api = { dist, clamp, lineIntersection, pointSegmentDistance, isPinched };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AirGeometry = api;
})(typeof window !== 'undefined' ? window : globalThis);
