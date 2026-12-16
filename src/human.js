/* StrideX-QC · 보행 재구성 — 걷는 뼈 모형을 측면 · 정면 두 시점으로 함께 보여 줌 (three.js)
 * 뼈 모형: OpenSim Gait 2392 모델의 뼈 형상 (Delp 외, CC BY 3.0) — skeleton.js. 골반 · 넓적다리뼈 · 정강뼈와 종아리뼈 · 발 · 몸통(척추 · 갈비뼈 · 머리뼈)
 * 관절 위치: MakeHuman 여성 · 남성 체형 (CC0) — body.js. 성별 · 키 · 발 사이즈 · 다리 길이 좌우 차를 반영해 뼈를 그 자리에 맞춰 놓음
 * 다리 동작은 gait.js가 요약 측정값으로 재구성한 것 (측정된 동작이 아님). 몸통은 움직이지 않음
 */
(function () {
  'use strict';
  const T = window.THREE, B = window.SX_BODY, K = window.SX_SKEL;
  if (!T || !B || !K) { window.SXH = null; return; }

  const dec = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const V3 = (x, y, z) => new T.Vector3(x, y, z), rad = d => d * Math.PI / 180, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const BONES = B.bones.concat(['L', 'R'].map(sd => ({ n: 'toes.' + sd, p: B.bones.findIndex(b => b.n === 'foot.' + sd) })));   // 발가락 관절은 뼈 모형에서 더함
  const bi = {}; BONES.forEach((b, i) => { bi[b.n] = i; });
  const C = { bg: '#F1F3F6', bone: '#EDE8DC', L: '#3D6AE0', R: '#EE8327', mat: '#E6E9EE' };
  const TILE = 0.5, MATW = 0.92, TINT = 0.62;                   // 다리뼈에 L · R 색을 입히는 정도

  /* 뼈 모형 자료 풀기 (분절 좌표계 · m) */
  const SEG = {}; for (const k in K.seg) { const g = K.seg[k], q = new Int16Array(dec(g.v).buffer), v = new Float32Array(q.length); for (let i = 0; i < q.length; i++) v[i] = q[i] / K.q; SEG[k] = { v, i: new Uint16Array(dec(g.i).buffer), mn: g.mn, mx: g.mx }; }
  const AN = K.anchor;
  /* 신체 정보 → 관절 위치. 성별로 여성 · 남성 체형(없으면 중간)을 고름. 키 · 발 사이즈 · 다리 길이는 뒤에서 크기로 반영 */
  function fitBody(b) {
    const m = b.sex === 'M' ? 1 : b.sex === 'F' ? 0 : 0.5, lerp = (x, y) => x + (y - x) * m, heads = new Float32Array(BONES.length * 3);
    B.F.h.forEach((h, i) => { for (let a = 0; a < 3; a++) heads[i * 3 + a] = lerp(h[a], B.M.h[i][a]); });
    // 엉덩관절 사이 너비는 뼈 모형의 골반 비율로 (체형 자료의 관절은 해부학적 위치보다 바깥에 있어 골반이 커짐). 여성은 조금 넓게
    const hw = Math.abs(AN.hipL[0]) * lerp(B.F.height, B.M.height) / 1.78 * (1.06 - 0.06 * m); heads[bi['upperleg01.L'] * 3] = hw; heads[bi['upperleg01.R'] * 3] = -hw;
    const F = { heads, m, H: b.height || 1.62, h: lerp(B.F.height, B.M.height), foot: lerp(B.F.foot, B.M.foot), hb: lerp(B.F.hb, B.M.hb), headC: V3(0, lerp(B.F.headC[1], B.M.headC[1]), lerp(B.F.headC[2], B.M.headC[2])), map: {} };
    // 발: 뒤꿈치 – 발끝 길이와 발목 높이를 맞추는 변환. 발가락 관절 위치도 같은 변환으로
    for (const sd of ['L', 'R']) { const f = SEG['foot' + sd], t = SEG['toes' + sd], z0 = Math.min(f.mn[2], t.mn[2]), z1 = Math.max(f.mx[2], t.mx[2]), y0 = Math.min(f.mn[1], t.mn[1]), ai = bi['foot.' + sd] * 3, ax = heads[ai], ay = heads[ai + 1], az = heads[ai + 2];
      const kz = F.foot / (z1 - z0), ky = ay / -y0, zh = az - F.hb * F.foot, fn = p => p.set(ax + p.x * kz, (p.y - y0) * ky, zh + (p.z - z0) * kz); F.map[sd] = fn;
      const q = fn(V3(AN['mtp' + sd][0], AN['mtp' + sd][1], AN['mtp' + sd][2])), ti = bi['toes.' + sd] * 3; heads[ti] = q.x; heads[ti + 1] = q.y; heads[ti + 2] = q.z; }
    F.pivot = heads[bi['toes.L'] * 3 + 2] - heads[bi['foot.L'] * 3 + 2];
    return F;
  }

  const DIM = {};
  let S = null;
  /* 뼈 모형 조립: 분절마다 뼈 형상을 관절 위치에 맞춰 놓음 (크기 · 방향), 뼈대의 해당 뼈에 붙임 */
  function bodyGeometry(F) {
    const H = n => V3(F.heads[bi[n] * 3], F.heads[bi[n] * 3 + 1], F.heads[bi[n] * 3 + 2]), P = [], Cc = [], Bn = [], I = [], bone = new T.Color(C.bone), v = new T.Vector3();
    const add = (key, bn, col, f) => { const g = SEG[key], base = P.length / 3; for (let i = 0; i < g.v.length; i += 3) { v.set(g.v[i], g.v[i + 1], g.v[i + 2]); f(v); P.push(v.x, v.y, v.z); Cc.push(col.r, col.g, col.b); Bn.push(bn); } for (let i = 0; i < g.i.length; i++) I.push(base + g.i[i]); };
    const A = k => V3(AN[k][0], AN[k][1], AN[k][2]);
    // 골반: 좌우 엉덩관절 중심을 맞춤
    const hL = H('upperleg01.L'), hR = H('upperleg01.R'), kp = hL.distanceTo(hR) / A('hipL').distanceTo(A('hipR')), hm = hL.clone().add(hR).multiplyScalar(0.5), om = A('hipL').add(A('hipR')).multiplyScalar(0.5), po = hm.clone().addScaledVector(om, -kp);
    add('pelvis', bi.root, bone, p => p.multiplyScalar(kp).add(po));
    // 몸통: 허리 관절에서 시작해 머리뼈 가운데가 몸의 머리 가운데에 오게 (크기 · 기울기)
    const back = A('back').multiplyScalar(kp).add(po), tv = F.headC.clone().sub(back), kt = tv.length() / A('skull').length(), tq = new T.Quaternion().setFromUnitVectors(A('skull').normalize(), tv.clone().normalize());
    add('torso', bi.spine02, bone, p => p.multiplyScalar(kt).applyQuaternion(tq).add(back));
    for (const sd of ['L', 'R']) {
      const col = bone.clone().lerp(new T.Color(C[sd]), TINT), hip = H('upperleg01.' + sd), knee = H('lowerleg01.' + sd), ank = H('foot.' + sd);
      const limb = (key, a, b2, an, bn) => { const d = b2.clone().sub(a), k = d.length() / an.length(), q = new T.Quaternion().setFromUnitVectors(an.clone().normalize(), d.normalize()); add(key, bn, col, p => p.multiplyScalar(k).applyQuaternion(q).add(a)); };
      limb('femur' + sd, hip, knee, A('knee'), bi['upperleg01.' + sd]); limb('shank' + sd, knee, ank, A('ankle'), bi['lowerleg01.' + sd]);
      add('foot' + sd, bi['foot.' + sd], col, F.map[sd]); add('toes' + sd, bi['toes.' + sd], col, F.map[sd]);
    }
    const n = P.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4); Bn.forEach((bk, j) => { si[j * 4] = bk; sw[j * 4] = 1; });
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(Float32Array.from(P), 3)); geo.setIndex(new T.BufferAttribute(Uint16Array.from(I), 1));
    geo.setAttribute('color', new T.BufferAttribute(Float32Array.from(Cc), 3)); geo.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
    geo.computeVertexNormals();
    return geo;
  }
  function makeFigure(geo, heads, kf, kl) {
    const hp = i => [heads[i * 3], heads[i * 3 + 1], heads[i * 3 + 2]];
    const bones = BONES.map(b => { const o = new T.Bone(); o.name = b.n; return o; });
    BONES.forEach((b, i) => { const h = hp(i), p = b.p >= 0 ? hp(b.p) : [0, 0, 0]; bones[i].position.set(h[0] - p[0], h[1] - p[1], h[2] - p[2]); if (b.p >= 0) bones[b.p].add(bones[i]); });
    const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: T.DoubleSide });
    const mesh = new T.SkinnedMesh(geo, mat); mesh.castShadow = true; mesh.frustumCulled = false;
    mesh.add(bones[0]); mesh.bind(new T.Skeleton(bones));
    for (const sd of ['L', 'R']) { bones[bi['upperleg01.' + sd]].scale.setScalar(kl[sd]); bones[bi['foot.' + sd]].scale.setScalar(kf / kl[sd]); }   // 다리 길이 좌우 차 · 발 사이즈
    const group = new T.Group(); group.rotation.y = Math.PI / 2; group.add(mesh);
    return { group, mesh, mat, bones };
  }
  /* 대상자의 신체 정보로 모형을 다시 만듦. 돌려주는 값: 보행 재구성에 넣을 치수(m)와 반영 내용 */
  function setBody(b) {
    b = b || {}; const key = [b.sex, b.height, b.foot, b.leg && b.leg.L, b.leg && b.leg.R].join('|');
    if (!S) build();
    if (S.bodyKey === key) return S.fit;
    const F = fitBody(b), hd = n => V3(F.heads[bi[n] * 3], F.heads[bi[n] * 3 + 1], F.heads[bi[n] * 3 + 2]);
    Object.assign(DIM, { height: F.h, thigh: hd('upperleg01.L').distanceTo(hd('lowerleg01.L')), shank: hd('lowerleg01.L').distanceTo(hd('foot.L')), ankleH: hd('foot.L').y, foot: F.foot, hbRatio: F.hb, hipW: hd('upperleg01.L').x });
    const k = F.H / F.h, kf = b.foot ? clamp(b.foot / (DIM.foot * k), 0.85, 1.2) : 1, lm = b.leg ? (b.leg.L + b.leg.R) / 2 : 0, kl = { L: b.leg ? clamp(b.leg.L / lm, 0.94, 1.06) : 1, R: b.leg ? clamp(b.leg.R / lm, 0.94, 1.06) : 1 };
    S.rest = {}; for (const [n, a, c] of [['thigh', 'upperleg01', 'lowerleg01'], ['shank', 'lowerleg01', 'foot']])
      for (const s of ['L', 'R']) S.rest[n + s] = hd(c + '.' + s).sub(hd(a + '.' + s)).normalize();
    const root0 = hd('root'), hipMid = hd('upperleg01.L').add(hd('upperleg01.R')).multiplyScalar(0.5);
    S.off = { mid: hipMid.clone().sub(root0), L: hd('upperleg01.L').sub(root0), R: hd('upperleg01.R').sub(root0) };
    if (S.fig) { S.scene.remove(S.fig.group); S.fig.mesh.geometry.dispose(); S.fig.mat.dispose(); S.fig.mesh.skeleton.dispose(); }
    S.fig = makeFigure(bodyGeometry(F), F.heads, kf, kl); S.scene.add(S.fig.group); S.kl = kl; S.hipY = hd('upperleg01.L').y;
    S.bodyKey = key;
    S.fit = { input: { height: F.H, thigh: { L: DIM.thigh * k * kl.L, R: DIM.thigh * k * kl.R }, shank: { L: DIM.shank * k * kl.L, R: DIM.shank * k * kl.R }, ankleH: DIM.ankleH * k * kf, foot: DIM.foot * k * kf, hbRatio: DIM.hbRatio, pivot: F.pivot * k * kf },
      used: { sex: b.sex || null, height: b.height || null, foot: b.foot || null, leg: b.leg || null }, kf };
    return S.fit;
  }
  function build() {
    const scene = new T.Scene(); scene.background = new T.Color(C.bg);
    scene.add(new T.HemisphereLight(0xffffff, 0xcfd5de, 1.35));
    const key = new T.DirectionalLight(0xffffff, 2.0); key.position.set(-1.6, 5, 3.2); key.target.position.set(0, 0.6, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2.4, bottom: -1, near: 0.5, far: 12 });
    scene.add(key); scene.add(key.target);
    const fill = new T.DirectionalLight(0xdfe8ff, 0.8); fill.position.set(4, 2.5, -2); scene.add(fill);
    const floor = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: 0.1 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.002; floor.receiveShadow = true; scene.add(floor);
    // 보행로: 걷는 사람은 가운데 두고 바닥이 뒤로 흐름
    const tc = document.createElement('canvas'); tc.width = 128; tc.height = 128; const x2 = tc.getContext('2d');
    x2.fillStyle = C.mat; x2.fillRect(0, 0, 128, 128); x2.fillStyle = '#D9DEE6'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) x2.fillRect(i * 16 + 7, j * 16 + 7, 2, 2);
    x2.fillStyle = '#C6CDD8'; x2.fillRect(0, 0, 2, 128);
    const tex = new T.CanvasTexture(tc); tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(16 / TILE, MATW / TILE); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const mat = new T.Mesh(new T.PlaneGeometry(16, MATW), new T.MeshStandardMaterial({ map: tex, roughness: 0.95 })); mat.rotation.x = -Math.PI / 2; mat.receiveShadow = true; scene.add(mat);
    const prints = []; for (let i = 0; i < 8; i++) { const m = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); prints.push(m); }
    S = { scene, fig: null, rest: null, off: null, tex, prints, footKey: '', camS: new T.PerspectiveCamera(24, 1, 0.1, 60), camF: new T.PerspectiveCamera(24, 1, 0.1, 60) };
  }
  function canvas() {
    if (S && S.renderer) return S.renderer.domElement;
    if (S && S.failed) return null;
    try {
      if (!S) build();
      const c = document.createElement('canvas'); c.id = 'g-gl';
      const r = new T.WebGLRenderer({ canvas: c, antialias: true, powerPreference: 'high-performance' });
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.outputColorSpace = T.SRGBColorSpace; r.setScissorTest(true);
      S.renderer = r; return c;
    } catch (e) { S = S || {}; S.failed = true; return null; }
  }

  /* 자세 — 모형 좌표: X 왼쪽 · Y 위 · Z 앞 (크기 조정 전 단위) */
  const qAx = (x, y, z, a) => new T.Quaternion().setFromAxisAngle(V3(x, y, z), a);
  const fromTo = (a, b) => new T.Quaternion().setFromUnitVectors(a, b);
  const TAU = Math.PI * 2;
  function pose(P, g, s) {
    const fig = S.fig, q = window.SXG.pose(P, g), bn = n => fig.bones[bi[n]], setLocal = (n, w, pw) => bn(n).quaternion.copy(pw.clone().invert().multiply(w));
    const sp = clamp(P.speed / 1.1, 0.45, 1.15);
    const yaw = -rad(4.5) * sp * Math.cos(TAU * g);            // 골반 회전: 내딛는 쪽이 앞으로
    const roll = rad(3.2) * sp * Math.sin(TAU * (g + 0.03));     // 골반 기울기: 유각기 쪽이 내려감
    const Rp = qAx(0, 1, 0, yaw).multiply(qAx(0, 0, 1, roll));
    const M = V3(0.02 * sp * Math.sin(TAU * (g + 0.02)), q.hip.y / s - DIM.hipW * Math.abs(Math.sin(roll)), 0);   // 골반 중심: 지지하는 쪽으로 조금 옮겨 감
    const rootPos = M.clone().sub(S.off.mid.clone().applyQuaternion(Rp));
    for (const b of fig.bones) b.quaternion.identity();
    bn('root').position.copy(rootPos); bn('root').quaternion.copy(Rp);
    const J = {};
    for (const sd of ['L', 'R']) {
      const l = q[sd], sg = sd === 'L' ? 1 : -1, Lt = DIM.thigh * S.kl[sd], Ls = DIM.shank * S.kl[sd];
      const H = rootPos.clone().add(S.off[sd].clone().applyQuaternion(Rp)), A = V3(sg * 0.075, l.ankle.y / s, l.ankle.x / s);
      const v = A.clone().sub(H), d = Math.min(v.length(), Lt + Ls - 1e-4), u = v.clone().normalize();
      const pole = V3(0, 0, 1).addScaledVector(u, -u.z).normalize(), a1 = Math.acos(clamp((Lt * Lt + d * d - Ls * Ls) / (2 * Lt * d), -1, 1));
      const K = H.clone().addScaledVector(u, Lt * Math.cos(a1)).addScaledVector(pole, Lt * Math.sin(a1)), A2 = H.clone().addScaledVector(u, d);
      const Rt = fromTo(S.rest['thigh' + sd], K.clone().sub(H).normalize());
      const Rs = fromTo(S.rest['shank' + sd].clone().applyQuaternion(Rt), A2.clone().sub(K).normalize()).multiply(Rt);
      const Rf = qAx(0, 1, 0, sg * rad(6)).multiply(qAx(1, 0, 0, -rad(l.phi)));
      setLocal('upperleg01.' + sd, Rt, Rp); setLocal('lowerleg01.' + sd, Rs, Rt); setLocal('foot.' + sd, Rf, Rs);
      // 발가락: 딛고 있는 동안 뒤꿈치가 들리면 바닥에 평평하게 남고(최대 45°), 발이 떨어지면 유각기 초반에 부드럽게 펴짐
      const Sd = P.side[sd], rel = l.stance ? 1 : Math.max(0, 1 - (l.p - Sd.s) / ((1 - Sd.s) * 0.12)), ta = Math.max(-38, Math.min(0, l.phi)) * rel * rel * (3 - 2 * rel);
      bn('toes.' + sd).quaternion.copy(qAx(1, 0, 0, rad(ta)));
      const w = p => ({ x: p.z * s, y: p.y * s, z: -p.x * s });
      J[sd] = { hip: w(H), knee: w(K), ankle: w(A2), angle: l.angle, stance: l.stance };
    }
    // 몸통 · 머리는 앞을 본 채로 둠 (보행 분석은 다리 중심)
    const Cq = qAx(1, 0, 0, rad(2));
    const D = Rp.clone().invert().multiply(Cq), step = new T.Quaternion().slerp(D, 1 / 3);
    for (const n of ['spine04', 'spine03', 'spine02']) bn(n).quaternion.copy(step);
    return J;
  }

  /* 한 프레임: 왼쪽 측면(시상면) · 오른쪽 정면(관상면) */
  function render(o) {
    const c = canvas(); if (!c) return null;
    if (!S.fig) setBody({});
    const { W, H, dpr, P, t, split } = o, r = S.renderer, s = P.height / DIM.height, g = t - Math.floor(t), Xw = P.stride * t;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { r.setPixelRatio(dpr); r.setSize(W, H, false); }
    S.fig.group.scale.setScalar(s);
    const J = pose(P, g, s);
    S.tex.offset.x = (Xw / TILE) % 1;
    // 발자국: 발이 닿은 자리가 바닥과 함께 뒤로 흘러감
    const fk = P.foot.toFixed(3); if (S.footKey !== fk) { const sh = new T.Shape(); o.outline.forEach(([u, v], i) => i ? sh.lineTo(u * P.foot, v * P.foot) : sh.moveTo(u * P.foot, v * P.foot)); sh.closePath(); const gm = new T.ShapeGeometry(sh); S.prints.forEach(m => { m.geometry.dispose(); m.geometry = gm; }); S.footKey = fk; }
    let k = 0; const n0 = Math.floor(t);
    for (let n = n0 - 4; n <= n0 && k < S.prints.length; n++) for (const sd of ['L', 'R']) {
      const Sd = P.side[sd], tc = n + Sd.off, age = t - tc; if (age < 0 || age > 2.6 || k >= S.prints.length) continue;
      const m = S.prints[k++]; m.visible = true; m.position.set(Sd.x0 + P.stride * tc - P.hb - Xw, 0.003, sd === 'L' ? -0.075 * s : 0.075 * s); m.scale.set(1, sd === 'L' ? 1 : -1, 1);
      m.material.color.set(C[sd]); m.material.opacity = 0.34 * clamp(age / 0.08, 0, 1) * clamp((2.6 - age) / 1.2, 0, 1);
    }
    for (; k < S.prints.length; k++) S.prints[k].visible = false;
    // 두 시점
    const th = Math.tan(rad(12)), top = o.zoom ? S.hipY * s + 0.2 : P.height + 0.16, bot = o.zoom ? -0.1 : -0.16, cy = (top + bot) / 2, vh = top - bot;     // 다리 확대: 골반 아래만
    const wS = Math.round(W * split), wF = W - wS, v = new T.Vector3();
    const view = (cam, x0, w, halfW, pos) => {
      const asp = w / H, dist = Math.max(vh / 2 / th, halfW / (th * asp)) * 1.03;
      cam.aspect = asp; cam.updateProjectionMatrix(); cam.up.set(0, 1, 0); cam.position.set(pos[0] * dist, cy + 0.07 * dist, pos[1] * dist); cam.lookAt(0, cy, 0);
      r.setViewport(x0, 0, w, H); r.setScissor(x0, 0, w, H); r.render(S.scene, cam);
      return p => { v.set(p.x, p.y, p.z).project(cam); return { x: x0 + (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * H }; };
    };
    const orbit = (x0, w, az, el) => {      // 오른쪽 화면: 끌어서 돌려 보는 시점 (az 0 = 정면, 180° = 뒤, el = 올려다본 각)
      const cam = S.camF, asp = w / H, dist = Math.max(vh / 2 / th, 0.55 / (th * asp)) * 1.06, ce = Math.cos(el);
      cam.aspect = asp; cam.updateProjectionMatrix(); cam.up.set(0, 1, 0); cam.position.set(Math.cos(az) * ce * dist, cy + Math.sin(el) * dist, Math.sin(az) * ce * dist); cam.lookAt(0, cy, 0);
      r.setViewport(x0, 0, w, H); r.setScissor(x0, 0, w, H); r.render(S.scene, cam);
      return p => { v.set(p.x, p.y, p.z).project(cam); return { x: x0 + (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * H }; };
    };
    const projS = view(S.camS, 0, wS, Math.max(0.62, P.stride * 0.5 + 0.2), [0, 1]);
    const projF = orbit(wS, wF, o.az || 0, o.el == null ? 0.07 : o.el);
    return { J, projS, projF, wS };
  }

  window.SXH = { DIM, C, canvas, render, setBody, supported: () => !!canvas() };
})();
