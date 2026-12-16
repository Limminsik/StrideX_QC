/* StrideX-QC · 보행 모식 모델
 * 요약 측정값(보행 주기, 지지기 비율, 보폭, 무릎 최대 굴곡각·신전각, 다리 길이)으로
 * 옆에서 본 보행 자세를 재구성한다. 측정된 동작이 아니라 측정값에 맞춘 모식이다.
 *  - 지지기: 발을 지면(이동하는 바닥)에 고정하고 엉덩이–발목 사이를 역기구학으로 풂
 *  - 유각기: 일반적인 무릎 각도 곡선 형태를 측정한 최대 굴곡각·신전각에 맞춤
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SXG = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const frac = x => ((x % 1) + 1) % 1;
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const ease = (a, b, t) => a + (b - a) * smooth(t);

  /* 주기 함수용 단조 3차 보간 (넘침 없음) — keys: [[x, y], …], x는 0에서 시작해 1보다 작게 오름차순 */
  function pchip(keys) {
    const n = keys.length, X = keys.map(k => k[0]), Y = keys.map(k => k[1]);
    const xi = i => i < 0 ? X[i + n] - 1 : i >= n ? X[i - n] + 1 : X[i];
    const yi = i => Y[((i % n) + n) % n];
    const slope = i => (yi(i + 1) - yi(i)) / (xi(i + 1) - xi(i));
    const m = [];
    for (let i = 0; i < n; i++) { const a = slope(i - 1), b = slope(i); m[i] = a * b <= 0 ? 0 : 2 * a * b / (a + b); }
    return x => {
      x = frac(x); let i = 0; for (let j = 0; j < n; j++) if (X[j] <= x) i = j;
      const x0 = X[i], x1 = xi(i + 1), h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * yi(i + 1) + (t3 - t2) * h * m[(i + 1) % n];
    };
  }

  /* 일반적인 보행 무릎 각도 곡선 형태 (발끝 떼기 60% 기준, 0~1로 정규화) */
  const KNEE_T = pchip([[0, 5], [0.12, 18], [0.40, 3], [0.60, 40], [0.73, 62], [0.90, 10]]);
  const kneeShape = q => (KNEE_T(q) - 3) / 59;
  const warp = (p, s) => p < s ? 0.6 * p / s : 0.6 + 0.4 * (p - s) / (1 - s);

  const ANKLE_H = 0.075;
  const DEFAULTS = { T: 1.1, stance: 0.62, step: 0.55, flex: 60, ext: 4, leg: 0.85, foot: 0.24, height: 1.62 };

  /* 골반 높이는 초기 접지(낮음)–중간 지지기(높음)를 잇는 매끄러운 곡선으로 두고,
   * 지지 발은 지면에 고정한 채 뒤꿈치 들림을 무릎 각도 모식 곡선에 맞춰 푼다 */
  function prepare(input) {
    input = input || {};
    const P = { T: input.T || DEFAULTS.T, height: input.height || DEFAULTS.height, foot: input.foot || DEFAULTS.foot, ah: input.ankleH || ANKLE_H, side: {} };
    for (const sd of ['L', 'R']) {
      const leg = (input.leg && input.leg[sd]) || DEFAULTS.leg;
      const flex = (input.flex && input.flex[sd]) ?? DEFAULTS.flex, ext = (input.ext && input.ext[sd]) ?? DEFAULTS.ext;
      P.side[sd] = {
        s: clamp((input.stance && input.stance[sd]) || DEFAULTS.stance, 0.53, 0.8),
        step: clamp((input.step && input.step[sd]) || DEFAULTS.step, 0.1, 1.2),
        flex: Math.max(flex, ext + 5), ext,
        Lt: (input.thigh && input.thigh[sd]) || (leg - P.ah) / 2, Ls: (input.shank && input.shank[sd]) || (leg - P.ah) / 2, off: sd === 'L' ? 0 : 0.5,
      };
    }
    P.stride = P.side.L.step + P.side.R.step;
    P.speed = P.stride / P.T;
    P.hb = (input.hbRatio || 0.23) * P.foot; P.tf = input.pivot ? Math.min(input.pivot, P.foot - P.hb) : P.foot - P.hb;   // 뒤꿈치를 들 때 도는 자리: 발가락 관절이 있으면 발볼, 없으면 발끝
    const d = (P.side.L.step - P.side.R.step) / 4, x0m = 0.25 * P.stride;
    P.side.L.x0 = x0m + d; P.side.R.x0 = x0m - d;
    for (const sd of ['L', 'R']) {
      const S = P.side[sd];
      S.pFlat = 0.13 * S.s;
      S.reach = k => Math.sqrt(S.Lt * S.Lt + S.Ls * S.Ls + 2 * S.Lt * S.Ls * Math.cos(rad(k)));
      S.pz = clamp(S.x0 / P.stride, S.pFlat + 0.03, S.s - 0.12);          // 발목이 엉덩관절 바로 아래에 오는 때
      const a0 = ankleAt(P, S, 0, 15);
      S.hIC = a0.y + Math.sqrt(Math.max(0.01, S.reach(kneeModel(P, sd, 0)) ** 2 - a0.x ** 2));
      S.hMid = P.ah + S.reach(kneeModel(P, sd, S.pz));
    }
    for (const sd of ['L', 'R']) {            // 지지기 ↔ 유각기를 매끄럽게 잇는 값
      const S = P.side[sd], pe = S.s - 1e-6;
      const to = stanceFoot(P, sd, pe, hipHeight(P, S.off + pe)), ic = stanceFoot(P, sd, 0, hipHeight(P, S.off));
      S.pitchTO = to.phi; S.axTO = to.x; S.axIC = ic.x;
      S.dTO = ikKnee(S, to, hipHeight(P, S.off + pe)) - kneeModel(P, sd, S.s);
      S.dIC = ikKnee(S, ic, hipHeight(P, S.off)) - kneeModel(P, sd, 0);
    }
    return P;
  }
  const kneeOf = (S, d) => 180 - deg(Math.acos(clamp((S.Lt * S.Lt + S.Ls * S.Ls - d * d) / (2 * S.Lt * S.Ls), -1, 1)));   // 엉덩관절–발목 거리 → 무릎 굴곡각
  const ikKnee = (S, a, h) => kneeOf(S, Math.hypot(a.x, h - a.y));

  /* 무릎 각도 모식 곡선 (°) — 측정한 최대 굴곡각·신전각·지지기 비율에 맞춤 */
  function kneeModel(P, sd, p) { const S = P.side[sd]; return S.ext + kneeShape(warp(frac(p), S.s)) * (S.flex - S.ext); }

  function footPitch(S, p) {               // 유각기 발 기울기 (°, 발끝이 들리면 +)
    const u = (p - S.s) / (1 - S.s);
    if (u < 0.35) return ease(S.pitchTO, 0.36 * S.pitchTO, u / 0.35);
    if (u < 0.8) return ease(0.36 * S.pitchTO, 12, (u - 0.35) / 0.45);
    return ease(12, 15, (u - 0.8) / 0.2);
  }
  function footPoints(P, ankle, phi) {
    const c = Math.cos(rad(phi)), s = Math.sin(rad(phi));
    return { heel: { x: ankle.x - P.hb * c + P.ah * s, y: ankle.y - P.hb * s - P.ah * c }, toe: { x: ankle.x + P.tf * c + P.ah * s, y: ankle.y + P.tf * s - P.ah * c } };
  }
  function ankleAt(P, S, p, phi) {         // 지지 발: 뒤꿈치(φ≥0) 또는 발끝(φ<0)을 지면에 고정
    const F = S.x0 - P.stride * p, c = Math.cos(rad(phi)), s = Math.sin(rad(phi));
    if (phi >= 0) return { x: F - P.hb + P.hb * c - P.ah * s, y: P.hb * s + P.ah * c, phi };
    return { x: F + P.tf - P.tf * c - P.ah * s, y: -P.tf * s + P.ah * c, phi };
  }
  function stanceFoot(P, sd, p, h) {
    const S = P.side[sd];
    if (p < S.pFlat) return ankleAt(P, S, p, ease(15, 0, p / S.pFlat));
    const flat = ankleAt(P, S, p, 0);
    if (p <= S.pz) return flat;
    const target = S.reach(kneeModel(P, sd, p)), dist = phi => { const b = ankleAt(P, S, p, phi); return Math.hypot(b.x, h - b.y); };
    if (dist(0) <= target) return flat;
    let lo = -85, hi = 0;
    if (dist(lo) > target) return ankleAt(P, S, p, lo);
    for (let i = 0; i < 32; i++) { const m = (lo + hi) / 2; if (dist(m) > target) hi = m; else lo = m; }
    return ankleAt(P, S, p, (lo + hi) / 2);
  }
  function hipHeight(P, g) {
    // 앞 지지기(초기 접지 → 발목이 엉덩관절 아래): 지지 다리 무릎이 모식 곡선을 따르는 높이
    // 뒤 지지기(→ 반대쪽 초기 접지): 중간 지지기 높이에서 반대쪽 초기 접지 높이로 늦게 내려감
    g = frac(g);
    for (const sd of ['L', 'R']) {
      const S = P.side[sd], p = frac(g - S.off);
      if (p <= S.pz) { const a = ankleAt(P, S, p, p < S.pFlat ? ease(15, 0, p / S.pFlat) : 0); return a.y + Math.sqrt(Math.max(0.01, S.reach(kneeModel(P, sd, p)) ** 2 - a.x ** 2)); }
      if (p <= 0.5) { const o = P.side[sd === 'L' ? 'R' : 'L'], t = (p - S.pz) / (0.5 - S.pz); return S.hMid + (o.hIC - S.hMid) * smooth(t * t); }
    }
    return P.side.L.hMid;
  }

  function legPose(P, sd, g, hy) {
    const S = P.side[sd], p = frac(g - S.off), stance = p < S.s;
    let ankle, phi, k;
    if (stance) {
      const a = stanceFoot(P, sd, p, hy); ankle = { x: a.x, y: a.y }; phi = a.phi;
      k = kneeOf(S, Math.hypot(ankle.x, hy - ankle.y));
    } else {
      const u = (p - S.s) / (1 - S.s), m = -P.stride * (1 - S.s), t = clamp(u / 0.86, 0, 1);
      // 발목의 앞뒤 위치: 유각기 초·중반에 빠르게 앞으로 나가고, 닿기 직전에 살짝 되돌아옴 (양 끝 속도는 바닥 속도와 같게)
      const ax = S.axTO + (S.axIC - S.axTO) * t * t * t * (10 - 15 * t + 6 * t * t) + m * u * (1 - u) * (1 - u) + m * (u - 1) * u * u;
      phi = footPitch(S, p);
      k = kneeModel(P, sd, p) + S.dTO * (1 - smooth(u / 0.3)) + S.dIC * smooth((u - 0.75) / 0.25);
      let r = S.reach(clamp(k, 0, 150)); if (Math.abs(ax) > r * 0.98) r = Math.abs(ax) / 0.98;
      ankle = { x: ax, y: hy - Math.sqrt(r * r - ax * ax) };
      const fp = footPoints(P, ankle, phi), low = Math.min(fp.heel.y, fp.toe.y), need = 0.012 * Math.sin(Math.PI * u) - low;
      if (need > 0) ankle.y += need;                                    // 발이 지면 아래로 내려가지 않게
      k = kneeOf(S, Math.hypot(ankle.x, hy - ankle.y));
    }
    const d = Math.min(Math.hypot(ankle.x, hy - ankle.y), S.Lt + S.Ls), beta = Math.atan2(ankle.x, hy - ankle.y);
    const th = beta + Math.acos(clamp((S.Lt * S.Lt + d * d - S.Ls * S.Ls) / (2 * S.Lt * d), -1, 1));
    const knee = { x: S.Lt * Math.sin(th), y: hy - S.Lt * Math.cos(th) };
    const fp = footPoints(P, ankle, phi);
    return { p, stance, knee, ankle, heel: fp.heel, toe: fp.toe, phi, angle: k, model: kneeModel(P, sd, p), beta: deg(beta), shank: deg(beta) - k / 2 };
  }

  function pose(P, g) {
    g = frac(g);
    const hy = hipHeight(P, g), hip = { x: 0, y: hy };
    const L = legPose(P, 'L', g, hy), R = legPose(P, 'R', g, hy);
    const H = P.height, lean = rad(4), tl = 0.30 * H;
    const top = { x: tl * Math.sin(lean), y: hy + tl * Math.cos(lean) };
    const head = { x: top.x + 0.075 * H * Math.sin(lean) + 0.01, y: top.y + 0.075 * H, r: 0.062 * H };
    const arm = leg => {
      const a = rad(-0.55 * leg.beta), ua = 0.165 * H, fa = 0.15 * H, sh = { x: top.x - 0.01, y: top.y - 0.03 * H };
      const el = { x: sh.x + ua * Math.sin(a), y: sh.y - ua * Math.cos(a) }, b = a + rad(18 + 14 * Math.max(0, Math.sin(a) * 3));
      return [sh, el, { x: el.x + fa * Math.sin(b), y: el.y - fa * Math.cos(b) }];
    };
    return { g, hip, top, head, L, R, armL: arm(L), armR: arm(R), belt: frac(g) * P.stride };
  }

  function kneeCurve(P, sd, n = 100) { const a = []; for (let i = 0; i <= n; i++) a.push(kneeModel(P, sd, i / n)); return a; }

  return { prepare, pose, kneeModel, kneeCurve, DEFAULTS, frac };
});
