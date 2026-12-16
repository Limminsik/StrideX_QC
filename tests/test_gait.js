// 보행 모식 모델 시험: node tests/test_gait.js
const G = require('../src/gait.js');
let failures = 0; const check = (ok, msg) => { if (!ok) { failures++; console.log('  ✗ ' + msg); } };
const cases = {
  'SUBJ_046': { T: 1.35, stance: { L: .672, R: .673 }, step: { L: .530, R: .566 }, flex: { L: 53, R: 56 }, ext: { L: 3, R: 10 }, leg: { L: .85, R: .84 }, foot: .24, height: 1.55 },
  '정상 예': { T: 1.05, stance: { L: .61, R: .62 }, step: { L: .62, R: .61 }, flex: { L: 64, R: 62 }, ext: { L: 2, R: 3 }, leg: { L: .93, R: .93 }, foot: .25, height: 1.65 },
  '짧은 보폭': { T: 1.6, stance: { L: .72, R: .70 }, step: { L: .30, R: .34 }, flex: { L: 40, R: 45 }, ext: { L: 8, R: 6 }, leg: { L: .80, R: .80 }, foot: .23, height: 1.5 },
  '긴 보폭': { T: 0.95, stance: { L: .58, R: .58 }, step: { L: .80, R: .78 }, flex: { L: 70, R: 70 }, ext: { L: 0, R: 0 }, leg: { L: .95, R: .95 }, foot: .27, height: 1.78 },
  '기본값': {},
};
for (const [name, input] of Object.entries(cases)) {
  const P = G.prepare(input), N = 2000;
  let prev = null, maxJump = 0, at = '', minY = 1, hMin = 9, hMax = 0, peak = { L: 0, R: 0 }, stanceGap = 0, kmin = { L: 999, R: 999 }, seg = 0;
  for (let i = 0; i <= N; i++) {
    const q = G.pose(P, i / N);
    for (const sd of ['L', 'R']) {
      const l = q[sd];
      for (const pt of [l.knee, l.ankle, l.heel, l.toe]) check(isFinite(pt.x) && isFinite(pt.y), `${name} 유한한 값`);
      minY = Math.min(minY, l.heel.y, l.toe.y);
      if (l.stance) stanceGap = Math.max(stanceGap, Math.min(l.heel.y, l.toe.y));
      else peak[sd] = Math.max(peak[sd], l.angle);
      kmin[sd] = Math.min(kmin[sd], l.angle);
      seg = Math.max(seg, Math.abs(Math.hypot(l.knee.x - l.ankle.x, l.knee.y - l.ankle.y) - P.side[sd].Ls));
      if (prev) for (const k of ['knee', 'ankle', 'heel', 'toe']) { const j = Math.hypot(l[k].x - prev[sd][k].x, l[k].y - prev[sd][k].y); if (j > maxJump) { maxJump = j; at = `${sd} ${k} p=${l.p.toFixed(3)}`; } }
    }
    hMin = Math.min(hMin, q.hip.y); hMax = Math.max(hMax, q.hip.y); prev = q;
  }
  // 보폭: L 초기 접지 때 두 발 기준점 사이 거리 = L 보폭
  const refX = (sd, g) => P.side[sd].x0 - P.stride * G.frac(g - P.side[sd].off);
  check(Math.abs((refX('L', 0) - refX('R', 0)) - P.side.L.step) < 1e-9, `${name} L 보폭`);
  check(Math.abs((refX('R', .5) - refX('L', .5)) - P.side.R.step) < 1e-9, `${name} R 보폭`);
  check(minY > -0.002, `${name} 발이 지면 아래로 내려감 (${minY.toFixed(4)})`);
  check(stanceGap < 0.004, `${name} 지지기 발이 뜸 (${stanceGap.toFixed(4)})`);
  check(seg < 0.005, `${name} 정강이 길이가 변함 (${(seg * 1000).toFixed(1)} mm)`);
  check(maxJump < 0.012, `${name} 자세가 튐 (${maxJump.toFixed(4)} m/프레임)`);
  for (const sd of ['L', 'R']) check(Math.abs(peak[sd] - P.side[sd].flex) < 4, `${name} ${sd} 유각기 최대 굴곡 ${peak[sd].toFixed(1)}° ≠ 측정 ${P.side[sd].flex}°`);
  console.log(`${name.padEnd(9)} 골반 ${hMin.toFixed(3)}–${hMax.toFixed(3)} m · 프레임 간 최대 이동 ${(maxJump * 1000).toFixed(1)} mm (${at}) · 발끝 떼기 기울기 ${P.side.L.pitchTO.toFixed(0)}°/${P.side.R.pitchTO.toFixed(0)}° · 최대 굴곡 L ${peak.L.toFixed(1)}° R ${peak.R.toFixed(1)}° · 최소 L ${kmin.L.toFixed(1)}° R ${kmin.R.toFixed(1)}° · 속도 ${P.speed.toFixed(2)} m/s`);
}
console.log(failures ? `\n실패 ${failures}건` : '\n모든 시험 통과');
process.exit(failures ? 1 : 0);
