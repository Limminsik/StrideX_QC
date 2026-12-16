(function () {
  'use strict';
  const SX = window.SX;
  const $ = (s, el = document) => el.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f = (v, d = 3) => v == null || !isFinite(v) ? '—' : (+v).toFixed(d);
  const vc = v => v === SX.PASS ? 'p' : v === SX.FAIL ? 'f' : 'n';
  const vi = v => v === SX.PASS ? '✓' : v === SX.FAIL ? '✕' : '–';
  const K = ['v1', 'v2', 'v3'];
  const NO = { v1: '1', v2: '2', v3: '3' };
  const SYM = { v1: '①', v2: '②', v3: '③' };
  const COLOR = { p: '#0E8577', f: '#C0283F', n: '#B9BEC8' };
  const SENSORS = ['스마트 인솔', '보행매트', 'IMU 센서'];
  const SENSOR_ICON = { '스마트 인솔': 'IN', '보행매트': 'MT', 'IMU 센서': 'IMU' };
  const store = { get(k) { try { return JSON.parse(localStorage.getItem('stridex.' + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('stridex.' + k, JSON.stringify(v)); } catch (e) { } } };

  const state = {
    user: null, sets: [], active: -1, criteria: SX.clone(SX.CRITERIA['nia2025-knee-oa']),
    sel: null, day: 'avg', stab: '스마트 인솔', vtab: 'gait', list: 'all', q: '', modal: null, edit: false, mtab: 'subjects', ranAt: null,
  };
  const cur = () => state.sets[state.active] || null;
  const out = () => (cur() ? cur().out : null);
  const subj = id => out() && out().results.find(r => r.id === id);
  const order = r => (r.status === '재검토 대상' ? 0 : 1);
  const sorted = () => out().results.slice().sort((a, b) => order(a) - order(b) || a.id.localeCompare(b.id));

  /* ============ 데이터 수신 ============ */
  async function readFileList(list) {
    const arr = [];
    for (const file of list) {
      const n = file.name.toLowerCase();
      if (!n.endsWith('.json') && !n.endsWith('.csv')) continue;
      arr.push({ name: file.webkitRelativePath || file.name, text: await file.text() });
    }
    return arr;
  }
  async function entriesToFiles(items) {
    const res = [];
    const walk = entry => new Promise(ok => {
      if (entry.isFile) entry.file(fl => { res.push(fl); ok(); }, () => ok());
      else if (entry.isDirectory) {
        const r = entry.createReader(); const all = [];
        const next = () => r.readEntries(async es => { if (!es.length) { for (const e of all) await walk(e); ok(); } else { all.push(...es); next(); } }, () => ok());
        next();
      } else ok();
    });
    for (const it of items) { const e = it.webkitGetAsEntry && it.webkitGetAsEntry(); if (e) await walk(e); }
    return res;
  }
  const runSet = (set, crit = state.criteria) => SX.verify(SX.receive(set.files, set.datasetId), null, crit);
  function addSet(files, title) {
    if (!files.length) return toast('JSON·CSV 파일 없음');
    const datasetId = SX.detectDataset(files);
    if (!datasetId) return toast('데이터셋 구조를 알 수 없음');
    const set = { title, files, datasetId, out: null };
    try { set.out = runSet(set); } catch (e) { console.error(e); return toast('검증 오류: ' + e.message); }
    const same = state.sets.findIndex(s => s.title === title);
    if (same >= 0) state.sets[same] = set; else state.sets.push(set);
    state.active = same >= 0 ? same : state.sets.length - 1;
    state.ranAt = new Date(); state.list = 'all'; state.q = ''; state.day = 'avg';
    state.sel = sorted()[0] && sorted()[0].id; state.modal = null;
    render(); toast(`${title} · 대상자 ${set.out.summary.subjects}명`);
  }
  const rerunAll = () => { state.sets.forEach(s => { s.out = runSet(s); }); state.ranAt = new Date(); };
  const DEMOS = {
    sample: { title: '예시 데이터', tag: '7명 · 정상 · 무릎관절염', note: 'NIA 2025 근골격계 질환 보행 데이터 18개 파일 사본 — 검증 시연을 위해 다섯 곳의 값을 바꿈(식별자 · 보행 속도 · 질환 분류 라벨 · 증상 정보)', files: () => SX.injectErrors(window.SX_DEMO) },
    nia: { title: 'NIA 2025 원본', tag: '6명 · 바꾸지 않은 원본', note: 'NIA 2025 근골격계 질환 보행 데이터 18개 파일 그대로', files: () => window.SX_DEMO.map(x => ({ name: x.name, text: x.text })) },
    csv: { title: 'CSV 구조', tag: '6명 · 다른 파일 구조', note: '같은 값을 센서 유형별 CSV · 다른 항목 이름 · m/s 단위 · 문자 라벨로 바꾼 사본', files: () => SX.toCSVStructure(window.SX_DEMO) },
  };
  const demo = k => { if (!DEMOS[k]) return; addSet(DEMOS[k].files(), DEMOS[k].title); const s = cur(); if (s) s.note = DEMOS[k].note; };

  /* ============ Login ============ */
  function login() {
    return `<div class="login">
      <section class="lg-side">
        <div class="lg-brand"><svg width="36" height="36" viewBox="0 0 34 34"><rect x="1" y="1" width="32" height="32" rx="9" fill="#fff"/><path d="M8 22c3 0 4-10 7-10s3 8 6 8 3-5 5-5" fill="none" stroke="#12151C" stroke-width="2.2" stroke-linecap="round"/><circle cx="26" cy="15" r="2.4" fill="#B4233C"/></svg><b>StrideX<em>-QC</em></b></div>
        <div class="lg-copy"><div class="lg-eyebrow">MUSCULOSKELETAL · MULTIMODAL GAIT</div>
          <h1>근골격계 보행 생체신호<br>데이터 뷰어</h1>
          <ol>${K.map(k => `<li><span>${NO[k]}</span>${esc(SX.ITEMS[k].name)}</li>`).join('')}</ol></div>
        <div class="lg-foot">대한민국 특허출원 10-2026-0109940<br><span class="lg-pt">멀티모달 생체신호 데이터 품질을 위한 의미정확성 검증 장치 및 방법</span><br>© 2026 DAC Lab, Gachon University · Minsik Lim · v${SX.VERSION}</div>
      </section>
      <section class="lg-main"><form class="lg-card" id="login">
        <h2>Login</h2>
        <label><span>ID</span><input name="uid" required autocomplete="username" autocapitalize="off" spellcheck="false"></label>
        <label><span>Password</span><input name="pw" type="password" required autocomplete="current-password"></label>
        <p class="lg-err" id="lg-err" hidden></p>
        <button class="btn dark big" type="submit">Login</button>
        <div class="or"><span>또는</span></div>
        <button class="btn big" type="button" data-act="guest">예시 데이터로 둘러보기</button>
      </form></section></div>`;
  }

  /* ============ 작업 공간 ============ */
  function render() {
    document.body.classList.toggle('in', !!state.user);
    if (!state.user) { $('#root').innerHTML = login(); return; }
    const o = out();
    $('#root').innerHTML = `<div class="ws">${toolbar(o)}<div class="cols">${listPane(o)}${o ? viewer(o) + metaPane(o) : empty() + '<aside class="pane meta"></aside>'}</div>${statusBar(o)}</div>${state.modal ? modal(o) : ''}`;
    if (state.modal === 'criteria' && state.edit) updateImpact();
    drawGait();
    const s = $('.sitem.on'); if (s) { const p = s.parentElement; if (s.offsetTop < p.scrollTop || s.offsetTop > p.scrollTop + p.clientHeight - 60) p.scrollTop = s.offsetTop - 80; }
  }
  function toolbar(o) {
    const u = state.user;
    return `<header class="tb">
      <div class="tb-brand"><svg width="26" height="26" viewBox="0 0 34 34"><rect x="1" y="1" width="32" height="32" rx="9" fill="#12151C"/><path d="M8 22c3 0 4-10 7-10s3 8 6 8 3-5 5-5" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="26" cy="15" r="2.4" fill="#B4233C"/></svg><b>StrideX<em>-QC</em></b></div>
      <span class="sp"></span>
      <div class="menu"><button class="user" data-act="open-menu" title="작업자"><span>${esc((u.name || '?').slice(0, 1))}</span></button><div class="menu-p right">
        <div class="who"><b>${esc(u.name)}</b>${u.admin ? '<small>관리자</small>' : ''}</div><hr><button data-act="logout">작업 끝내기</button></div></div>
    </header>`;
  }
  function tbCheck() {
    const r = subj(state.sel); if (!r) return '';
    return `<div class="tbv"><span class="tbv-id mono">${esc(r.id)}</span>${K.map(k => `<button class="tbv-i ${vc(r[k].verdict)}" data-check="${k}" title="${esc(SX.ITEMS[k].name)} — ${esc(r[k].message)} (근거 보기)"><small>${esc(SX.ITEMS[k].name)}</small><span class="v ${vc(r[k].verdict)}">${NO[k]} ${vi(r[k].verdict)} ${esc(r[k].verdict)}</span></button>`).join('')}</div>`;
  }
  function statusBar(o) {
    const parts = o ? [`<b>${esc(cur().title)}</b>`, `대상자 ${o.summary.subjects}`, `파일 ${o.log.filter(l => l.status === 'ok').length}`] : ['데이터셋 없음'];
    return `<footer class="sb"><span class="sb-l">${parts.join('<i>·</i>')}</span><span class="sb-r">작업자 ${esc(state.user.name)}<i>·</i>🔒 브라우저 안에서만 처리<i>·</i>v${SX.VERSION}<i>·</i>© 2026 DAC Lab, Gachon University · Minsik Lim</span></footer>`;
  }
  function empty() {
    return `<main class="pane view"><div class="empty-ws"><div class="drop" id="drop"><b>근골격계 보행 생체신호 데이터셋을 올리세요</b><span>파일·폴더를 이 화면에 끌어다 놓거나 왼쪽 「업로드」 · JSON · CSV</span>
      <div class="row"><button class="btn dark" data-act="files">파일 선택</button><button class="btn" data-act="folder">폴더 선택</button><button class="btn" data-demo="sample">예시 데이터</button></div></div></div></main>`;
  }

  /* --- 왼쪽: 데이터셋(업로드 · 이름 바꾸기 · 삭제)과 대상자 목록 --- */
  function listPane(o) {
    const q = state.q.trim().toLowerCase(), rs = o ? sorted().filter(r => !q || r.id.toLowerCase().includes(q)) : [];
    const item = r => `<button class="sitem ${r.id === state.sel ? 'on' : ''}" data-sel="${esc(r.id)}">${esc(r.id)}</button>`;
    const sets = state.sets.map((s, i) => { const on = i === state.active, n = s.out ? s.out.summary.subjects : 0;
      const hd = state.rename === i ? `<div class="dsi on"><input class="ds-in" id="ds-in" data-i="${i}" value="${esc(s.title)}" maxlength="60"></div>`
        : `<div class="dsi ${on ? 'on' : ''}"><button class="dsi-b" data-ds="${i}" title="${esc(s.title)}"><span class="car">${on ? '▾' : '▸'}</span><b>${esc(s.title)}</b><small>대상자 ${n} · 파일 ${s.files.length}</small></button>
          ${state.del === i ? `<button class="dsi-a del" data-act="ds-del-ok" data-i="${i}">삭제</button><button class="dsi-a" data-act="ds-del-no">취소</button>` : `<button class="dsi-a" data-act="ds-rename" data-i="${i}" title="이름 바꾸기">✎</button><button class="dsi-a" data-act="ds-del" data-i="${i}" title="삭제">✕</button>`}</div>`;
      return hd + (on ? `<div class="dss"><div class="search-w"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="q" placeholder="대상자 식별자" value="${esc(state.q)}"></div>${rs.map(item).join('') || '<div class="empty sm">없음</div>'}</div>` : ''); }).join('');
    return `<aside class="pane list">
      <div class="dsh"><b>데이터셋</b><span class="lcount">${state.sets.length}</span><span class="sp"></span><div class="menu"><button class="btn sm dark" data-act="open-menu">＋ 업로드</button><div class="menu-p">
        <button data-act="files">파일 선택<small>JSON · CSV</small></button><button data-act="folder">폴더 선택<small>폴더 이름이 데이터셋 이름</small></button><hr><button data-demo="sample">예시 데이터<small>7명</small></button></div></div></div>
      <div class="slist">${sets || '<div class="empty sm">데이터셋 없음<br>「업로드」로 추가</div>'}</div>
      <input type="file" id="in-files" multiple accept=".json,.csv" hidden><input type="file" id="in-folder" webkitdirectory directory multiple hidden></aside>`;
  }
  const gcls = g => g === '무릎관절염' ? 'oa' : g === '정상' ? 'normal' : '';

  /* --- 가운데: 데이터 뷰어 --- */
  function viewer(o) {
    const r = subj(state.sel) || sorted()[0]; if (!r) return '<main class="pane view"></main>';
    state.sel = r.id; prepGait(r);
    const list = sorted(), i = list.findIndex(x => x.id === r.id), S = r.subject.sensors, has = t => S[t] ? '' : ' <i class="off">없음</i>';
    const tabs = [['gait', '보행 분석', `IMU 센서${has('IMU 센서')} · 보행매트${has('보행매트')}`], ['insole', '스마트 인솔', `측정 기간 ${S['스마트 인솔'] && S['스마트 인솔'].periodic ? S['스마트 인솔'].periods.length + '개' : ''}${has('스마트 인솔')}`]];
    const head = `<div class="vh"><div class="vh-t"><h1>${esc(r.id)}</h1><span class="lab-c ${gcls(r.group)}"><code>${esc(r.label ?? '—')}</code>${esc(r.group || '—')}</span><span class="sp"></span>
        <button class="nb" ${list[i - 1] ? `data-sel="${esc(list[i - 1].id)}"` : 'disabled'} title="이전">‹</button><span class="muted small">${i + 1} / ${list.length}</span><button class="nb" ${list[i + 1] ? `data-sel="${esc(list[i + 1].id)}"` : 'disabled'} title="다음">›</button></div>
      <nav class="vtabs">${tabs.map(([k, n, sub]) => `<button data-vtab="${k}" class="${state.vtab === k ? 'on' : ''}"><b>${n}</b><small>${sub}</small></button>`).join('')}</nav></div>`;
    return `<main class="pane view" id="view">${head}${state.vtab === 'insole' ? insoleSection(r) : gaitCard(r)}</main>`;
  }

  /* --- 센서 데이터: 측정 기간(스마트 인솔) + 센서 유형별 항목 --- */
  const nrCache = { key: '', m: {} };
  function normRange(t, k, mul) {
    const key = state.active + ':' + (state.ranAt ? +state.ranAt : 0); if (nrCache.key !== key) { nrCache.key = key; nrCache.m = {}; }
    const id = t + '|' + k; if (id in nrCache.m) return nrCache.m[id];
    const a = []; let n = 0;
    for (const r of sorted().filter(x => x.group === '정상')) { const e = r.subject.sensors[t]; if (!e) continue; const v = vals(e, 'avg')[k]; if (!v) continue; const xs = [v.L, v.R, v.L == null && v.R == null ? v.value : null].filter(x => x != null && isFinite(x)); if (xs.length) { n++; a.push(...xs.map(x => x * mul)); } }
    return (nrCache.m[id] = a.length ? { lo: Math.min(...a), hi: Math.max(...a), n } : null);
  }
  function sensorPanel(r, t, opt = {}) {
    const e = r.subject.sensors[t], row = r.v1.rows.find(x => x.type === t), ok = e && row && row.ok && !row.duplicates;
    const hd = `<div class="spn-h"><span class="ln-c">${SENSOR_ICON[t]}</span><div class="spn-t"><b>${esc(t)}</b><small class="mono">${e ? esc(e.file) : '파일 없음'}</small></div><span class="sp"></span>${e ? `<span class="sid mono ${ok ? '' : 'no'}" title="파일에 적힌 대상자 식별자">${esc(e.idRaw)}</span>` : ''}</div>`;
    if (!e) { const clue = (r.v1.clues || []).find(c => c.type === t); return `<section class="spn off">${hd}<div class="spn-x">데이터 없음${clue ? `<small>같은 번호 파일 <span class="mono">${esc(clue.file)}</span>의 식별자 <button class="lnk mono" data-sel="${esc(clue.id)}">${esc(clue.id)} →</button></small>` : ''}</div></section>`; }
    const v = vals(e, state.day), keys = Object.keys(SX.VARS).filter(k => v[k] && (v[k].L != null || v[k].R != null || v[k].value != null));
    const rows = keys.map(k => {
      const x = v[k], u = SX.VARS[k].canon, keepM = k === 'gait_distance', mul = u === 'm' && !keepM ? 100 : 1, pair = x.L != null || x.R != null, nb = normRange(t, k, mul);
      const vs = pair ? [{ v: x.L != null ? x.L * mul : null, c: 'L' }, { v: x.R != null ? x.R * mul : null, c: 'R' }] : [{ v: x.value * mul, c: 'm' }];
      const dv = val => keepM ? f(val, 1) : disp(val, u), un = keepM ? 'm' : dunit(u);
      return `<div class="si"><div class="si-t"><span>${esc(SX.VARS[k].term)}</span><b class="mono">${pair ? `<span class="cL">${dv(x.L)}</span><i>/</i><span class="cR">${dv(x.R)}</span>` : dv(x.value)}<small>${esc(un)}</small></b></div>${rangeBar(vs, nb, null, false)}</div>`;
    }).join('');
    const dayName = e.periodic ? (state.day !== 'avg' && e.periods[state.day] ? e.periods[state.day].label : '평균') : '';
    return `<section class="spn ${opt.cls || ''}">${hd}<div class="spn-m">${e.periodic ? `측정 기간 ${e.periods.length}개 · ${esc(dayName)}` : '1회 측정'}</div><div class="si-l">${rows || '<div class="empty sm">항목 없음</div>'}</div></section>`;
  }
  const nbLegend = () => { const n = Math.max(0, ...Object.values(nrCache.m).filter(Boolean).map(x => x.n)); return `<span class="lg"><i class="L"></i>L<i class="R"></i>R${n ? `<i class="nb"></i>정상 분류군 ${n}명 범위` : ''}</span>`; };

  /* --- 스마트 인솔: 측정 기간(Day)별 기록 --- */
  const TREND = [['stride_length', '보폭 정보', 'cm', 100, 1], ['gait_speed', '보행 속도 정보', 'm/s', 1, 2], ['gait_distance', '보행 거리', 'm', 1, 1], ['balance', '체중 분배 비율', '%', 1, 1]];
  function trendChart(e, key, name, unit, mul, d, extra) {
    const ps = e.periods, n = ps.length, ser = extra || ps.map(p => p.vars[key] || null);
    const pair = ser.some(x => x && (x.L != null || x.R != null)), lines = pair ? ['L', 'R'] : ['value'];
    const all = []; ser.forEach(x => { if (x) lines.forEach(c => { if (x[c] != null && isFinite(x[c])) all.push(x[c] * mul); }); });
    if (!all.length) return '';
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * 0.2 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad;
    const W = 240, H = 64, X = i => 8 + (n === 1 ? (W - 16) / 2 : i * (W - 16) / (n - 1)), Y = v => 6 + (hi - v) / (hi - lo) * (H - 14);
    const path = c => ser.map((x, i) => x && x[c] != null ? `${X(i).toFixed(1)},${Y(x[c] * mul).toFixed(1)}` : null).filter(Boolean).join(' ');
    const sel = state.day === 'avg' ? null : state.day, cur = sel == null ? null : ser[sel];
    const val = x => x ? (pair ? `<span class="cL">${f(x.L * mul, d)}</span> / <span class="cR">${f(x.R * mul, d)}</span>` : f(x.value * mul, d)) : '—';
    const avg = {}; lines.forEach(c => { const a = ser.filter(x => x && x[c] != null).map(x => x[c]); avg[c] = a.length ? a.reduce((s2, v) => s2 + v, 0) / a.length : null; });
    return `<div class="tr"><div class="tr-h"><span>${esc(name)}</span><b class="mono">${val(cur || avg)}<small>${esc(unit)}</small></b></div>
      <svg viewBox="0 0 ${W} ${H}" class="tr-c" preserveAspectRatio="none">${sel != null ? `<rect x="${X(sel) - 7}" y="0" width="14" height="${H}" class="tr-sel"/>` : ''}${lines.map(c => `<polyline points="${path(c)}" class="tr-l ${c}"/>${ser.map((x, i) => x && x[c] != null ? `<circle cx="${X(i)}" cy="${Y(x[c] * mul)}" r="2.2" class="tr-d ${c}"/>` : '').join('')}`).join('')}</svg></div>`;
  }
  function insoleSection(r) {
    const e = r.subject.sensors['스마트 인솔'], v2 = r.v2, gc = v2.gc;
    if (!e) return `<section class="card ins"><div class="card-h"><b>스마트 인솔</b></div><div class="spg one">${sensorPanel(r, '스마트 인솔')}</div></section>`;
    const n = e.periodic ? e.periods.length : 1;
    const days = e.periodic ? `<div class="sd-dl">${['avg', ...e.periods.map((_, i) => i)].map(i => { const x = i === 'avg' ? (gc ? { value: v2.mean } : null) : gc && gc.series[i]; const lab = i === 'avg' ? '평균' : e.periods[i].label.replace('Day ', 'Day '); return `<button class="dc ${state.day === i ? 'on' : ''}" data-day="${i}"><small>${esc(lab)}</small><b>${x && x.value != null ? f(x.value, 2) + '<i>s</i>' : '—'}</b>${x && x.L != null ? `<span><em class="cL">${f(x.L, 2)}</em> <em class="cR">${f(x.R, 2)}</em></span>` : ''}</button>`; }).join('')}</div>` : '';
    const pr = anim.press, dayLabel = state.day === 'avg' || !e.periodic ? '평균' : e.periods[state.day].label;
    const bal = sv(r, '스마트 인솔', 'balance', state.day), zn = ['전족부', '중족부', '후족부'], zmax = pr ? Math.max(1, ...pr.L.map(v => v || 0), ...pr.R.map(v => v || 0)) : 1;
    const zbar = (sd, i) => { const v = pr[sd][i]; return `<span class="bz ${sd}">${v == null ? '<em>—</em>' : `<em>${f(v, 0)}%</em><i style="width:${(v / zmax * 100).toFixed(1)}%"></i>`}</span>`; };
    const ptab = pr ? `<div class="bal">
      ${bal && bal.L != null && bal.R != null ? `<div class="bal-t">${esc(SX.VARS.balance.term)}</div><div class="bal-lr"><b class="cL">L ${f(bal.L, 0)}%</b><div class="bal-bar"><span class="L" style="width:${(bal.L / (bal.L + bal.R) * 100).toFixed(1)}%"></span><span class="R"></span><i></i></div><b class="cR">R ${f(bal.R, 0)}%</b></div>` : ''}
      <div class="bal-t">발바닥 압력 · 앞뒤 분포</div>
      <div class="bal-z">${zn.map((z, i) => `${zbar('L', i)}<b>${z}</b>${zbar('R', i)}`).join('')}</div></div>` : '';
    const trends = e.periodic ? [trendChart(e, null, '보행 주기', 's', 1, 2, gc ? gc.series.map(x => ({ L: x.L, R: x.R })) : e.periods.map(() => null)), ...TREND.map(([k, nm, u, m, d]) => trendChart(e, k, nm, u, m, d))].filter(Boolean).join('') : '';
    return `<section class="card ins"><div class="card-h"><b>스마트 인솔</b><span class="muted small">측정 기간 ${n}개</span><span class="sp"></span>${nbLegend()}</div>
      ${days ? `<div class="sd-days"><div class="sd-dh"><b>측정 기간별 보행 주기</b></div>${days}</div>` : ''}
      <div class="ins-b">
        <div class="gp"><div class="gp-h"><b>발바닥 압력 분포</b><span class="muted small">${esc(dayLabel)}</span><span class="sp"></span>${pr ? `<span class="seg mini">${[['walk', '보행 중'], ['avg', '평균']].map(([k, nm]) => `<button data-act="g-pmode" data-m="${k}" class="${anim.pmode === k ? 'on' : ''}">${nm}</button>`).join('')}</span>` : ''}</div>
          <div class="gp-p">${pr ? `<canvas id="g-pcv" width="300" height="260"></canvas>${ptab}` : '<div class="empty sm">발바닥 압력 분포 없음</div>'}</div></div>
        ${trends ? `<div class="gp"><div class="gp-h"><b>측정 기간별 변화</b><span class="muted small">Day 1 – ${n}</span></div><div class="trs">${trends}</div></div>` : ''}
      </div>
      <div class="spg one">${sensorPanel(r, '스마트 인솔', { cls: 'wide' })}</div></section>`;
  }

  /* --- 검증 근거: 규칙 → 사용한 데이터 → 판정 --- */
  const RULE = {
    v1: '센서 유형별 데이터에 적힌 대상자 식별자가 모두 같은지',
    v2: '보행 주기 = 보폭 정보(m) ÷ 보행 속도 정보(m/s)가 질환 분류군별 참조 범위 안인지',
    v3: '질환 분류 라벨과 증상 정보 · 진단 텍스트 · 질환 부위가 맞는지',
  };
  function checkPane(r) {
    const blk = (k, body) => `<section class="card chk ${vc(r[k].verdict)}" id="chk-${k}"><div class="chk-h"><span class="ino ${vc(r[k].verdict)}">${NO[k]}</span><div class="chk-t"><b>${esc(SX.ITEMS[k].name)}</b><small>${esc(RULE[k])}</small></div><span class="sp"></span>${chip(r[k].verdict)}</div><div class="chk-m ${vc(r[k].verdict)}">${esc(r[k].message)}</div>${body}</section>`;
    // ①
    const t1 = `<table class="t ct"><thead><tr><th>센서 유형</th><th>파일</th><th>파일에 적힌 대상자 식별자</th><th>결과</th></tr></thead><tbody>${r.v1.rows.map(x => {
      const clue = !x.file && (r.v1.clues || []).find(c => c.type === x.type), ok = x.ok && !x.duplicates;
      return `<tr class="${ok ? '' : 'bad'}"><td><i class="src">${SENSOR_ICON[x.type] || '•'}</i> ${esc(x.type)}</td><td class="mono">${x.file ? esc(x.file) : clue ? `없음<small>같은 번호 파일 ${esc(clue.file)}</small>` : '없음'}</td>
        <td class="mono">${x.id ? esc(x.id) : clue ? `<button class="lnk mono" data-sel="${esc(clue.id)}">${esc(clue.id)} →</button>` : '—'}</td><td>${ok ? '<span class="ok">일치</span>' : x.duplicates ? '<span class="bad">중복</span>' : x.file ? '<span class="bad">불일치</span>' : '<span class="bad">없음</span>'}</td></tr>`;
    }).join('')}</tbody></table><p class="formula">기준 대상자 식별자 <b class="mono">${esc(r.id)}</b> · 필요한 센서 유형 ${esc(out().criteria.requiredSensors.join(' · '))}</p>`;
    // ②
    const v2 = r.v2; let t2;
    if (!v2.gc) t2 = `<div class="empty sm">${esc(v2.message)}</div>`;
    else {
      const flags = new Set((v2.timeseries ? v2.timeseries.flags : []).map(q => q.index)), rng = v2.range, comp = v2.gc.method === 'computed';
      const rows = v2.gc.series.map((x, i) => { const outR = rng && (x.value < rng[0] || x.value > rng[1]); return `<tr class="${outR || flags.has(i) ? 'bad' : ''} ${state.day === i ? 'on' : ''}" data-day="${i}"><td>${esc(x.label)}</td>${comp ? `<td class="mono">${f(x.stride && x.stride.L, 2)} / ${f(x.stride && x.stride.R, 2)}</td><td class="mono">${f(x.speed, 3)}</td>` : ''}<td class="mono">${f(x.L, 3)} / ${f(x.R, 3)}</td><td class="mono"><b>${f(x.value, 3)}</b></td><td>${outR ? '<span class="bad">범위 밖</span>' : flags.has(i) ? '<span class="bad">급변</span>' : '<span class="muted">범위 안</span>'}</td></tr>`; }).join('');
      t2 = `<div class="gb"><div class="gc-mean ${vc(v2.verdict)}"><small>평균 보행 주기</small><b>${f(v2.mean)}<i>s</i></b><span>${esc(r.group || '')} 참조 범위<br>${rng ? `${f(rng[0])} – ${f(rng[1])} s` : '—'}</span></div><div class="gb-r">${chart(v2)}</div></div>
        <div class="tw2"><table class="t ct"><thead><tr><th>측정 기간</th>${comp ? '<th>보폭 정보 L / R (m)</th><th>보행 속도 정보 (m/s)</th>' : ''}<th>보행 주기 L / R (s)</th><th>평균 (s)</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
        ${v2.timeseries ? `<p class="formula">시계열적 일관성 (실시예) · 이웃한 측정 기간 사이 변화 ${f(v2.timeseries.threshold, 1)} s 초과 시 급변 — ${v2.timeseries.flags.length ? `<span class="bad">${v2.timeseries.flags.map(q => `${esc(q.label)} ${f(q.value, 2)} s`).join(', ')}</span>` : '없음'}</p>` : ''}
        ${v2.cross.length ? `<p class="formula">센서 유형 간 보행 측정값 (참고) — ${v2.cross.map(x => `${esc(x.term)} ${esc(x.a.sensor)} ${f(x.a.value, 2)} · ${esc(x.b.sensor)} ${f(x.b.value, 2)} ${esc(x.unit)} (차이 ${f(x.diffPct, 1)}%)`).join(' / ')}</p>` : ''}`;
    }
    // ③
    const v3 = r.v3, g = out().criteria.groups[r.group];
    const t3 = `<table class="t ct"><thead><tr><th>항목</th><th>기재값</th><th>${esc(r.group || '')} 기준</th><th>결과</th></tr></thead><tbody>
      <tr><td>질환 분류 라벨</td><td class="mono">${esc(r.label ?? '—')}</td><td>${esc(r.group || '질환 분류군 없음')}</td><td>${r.group ? '<span class="muted">기준 선택</span>' : '<span class="bad">기준 없음</span>'}</td></tr>
      ${v3.checks.map(c => `<tr class="${c.ok === false ? 'bad' : ''}"><td>${esc(c.name)}</td><td>${esc(c.actual ?? '—')}</td><td>${esc(c.expect)}</td><td>${c.ok === false ? '<span class="bad">불일치</span>' : c.ok ? '<span class="ok">일치</span>' : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table>
      ${(v3.aux || []).some(x => x.value != null) ? `<p class="formula">보조 지표 (참고 · 판정에 쓰지 않음) — ${v3.aux.filter(x => x.value != null).map(x => `${esc(x.term)} ${f(x.value, 2)} ${esc(x.unit)} · 정상 분류군 평균 ${f(x.ref, 2)}`).join(' / ')}</p>` : ''}
      ${v3.notes.length ? `<p class="note">한글 복원 ${v3.notes.length}건</p>` : ''}`;
    return `<div class="chks">${blk('v1', t1)}${blk('v2', t2)}${blk('v3', t3)}<p class="formula chk-f">판정 기준 <b>${esc(out().criteria.name)}</b> · <button class="lnk" data-modal="criteria">기준 보기</button> · 구분: 세 항목이 모두 적합이면 활용 가능 대상, 하나라도 아니면 재검토 대상</p></div>`;
  }

  /* 값 막대: 이 데이터셋 정상 분류군 범위(회색) · 참조 범위(초록) */
  function rangeBar(vs, band, ref, bad) {
    const pts = vs.map(x => x.v).filter(x => x != null && isFinite(x)); const all = pts.concat(band ? [band.lo, band.hi] : [], ref ? ref : []); if (!all.length) return '';
    let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * 0.15 || Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad;
    const X = v => ((v - lo) / (hi - lo) * 100).toFixed(2) + '%', W2 = (a, b2) => ((b2 - a) / (hi - lo) * 100).toFixed(2) + '%';
    return `<div class="rb">${ref ? `<span class="rb-ref" style="left:${X(ref[0])};width:${W2(ref[0], ref[1])}"></span>` : ''}${band ? `<span class="rb-nb" style="left:${X(band.lo)};width:max(3px,${W2(band.lo, band.hi)})"></span>` : ''}${vs.filter(x => x.v != null && isFinite(x.v)).map(x => `<i class="rb-d ${x.c} ${bad ? 'bad' : ''}" style="left:${X(x.v)}"></i>`).join('')}</div>`;
  }
  function sv(r, t, key, day = 'avg') { const e = r && r.subject.sensors[t]; if (!e) return null; const v = vals(e, day)[key]; return v || null; }
  /* ===== 보행 분석: 걷는 모습(측면 · 정면)과 그 아래 정량 분석 — 요약 측정값으로 재구성 (측정된 동작이 아님) ===== */
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const anim = { P: null, key: '', t: 0.1, last: 0, playing: !REDUCED, speed: 1, joints: true, az: 0, el: 0.07, zoom: false, curve: null, ph: null, band: null, bandKey: '', pmode: 'walk', press: null, src: {}, meas: {} };
  const FONT = '"Inter","Pretendard","Noto Sans KR",system-ui,sans-serif';
  const KC = { x0: 32, w: 356, y0: 16, h: 150, max: 80 };
  function gaitInput(r) {
    const B = ((r.v3.clinical || {}).body) || {}, num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : null; };
    const toM = (v, typ) => v == null ? null : [1, 0.01, 0.001].map(k => v * k).sort((a, b) => Math.abs(Math.log(a / typ)) - Math.abs(Math.log(b / typ)))[0];
    const lr = (t, k, scale = 1) => { const v = sv(r, t, k); return v && v.L != null && v.R != null ? { L: v.L * scale, R: v.R * scale } : null; };
    const inp = {}, src = {};
    const gc = lr('IMU 센서', 'gait_cycle');
    if (gc) { inp.T = (gc.L + gc.R) / 2; src.T = 'IMU'; }
    else if (r.v2.gc && r.v2.gc.series.length) { const a = r.v2.gc.series.map(x => x.value).filter(v => v != null).sort((x, y) => x - y); inp.T = a[Math.floor(a.length / 2)]; src.T = 'IN · 중앙값'; }
    if (inp.T) inp.T = Math.max(0.6, Math.min(3, inp.T));
    const st = lr('보행매트', 'stance_phase_rate', 0.01); if (st) { inp.stance = st; src.stance = 'MT'; }
    const sp = lr('보행매트', 'step_length'), sd = lr('스마트 인솔', 'stride_length', 0.5);
    if (sp) { inp.step = sp; src.step = 'MT'; } else if (sd) { inp.step = sd; src.step = 'IN · 보폭 정보 ÷ 2'; }
    const fx = lr('IMU 센서', 'knee_flexion_max'), ex = lr('IMU 센서', 'knee_extension_max');
    if (fx) { inp.flex = fx; src.flex = 'IMU'; } if (ex) { inp.ext = ex; src.ext = 'IMU'; }
    const lL = toM(num(B.leg_length_L), 0.85), lR = toM(num(B.leg_length_R), 0.85); if (lL && lR) { inp.leg = { L: lL, R: lR }; src.leg = '신체 정보'; }
    const fs = toM(num(B.foot_size), 0.25); if (fs) inp.foot = fs;
    const h = toM(num(B.height), 1.6); if (h) inp.height = h;
    return { inp, src };
  }
  const kneeCurveOf = P => { const c = { L: [], R: [] }; for (let i = 0; i <= 100; i++) { const q = SXG.pose(P, i / 100); c.L.push(q.L.angle); c.R.push(q.R.angle); } return c; };
  function gaitPhases(P) {                    // 보행 단계: 반대쪽 발끝 떼기 · 뒤꿈치 떼기 · 반대쪽 초기 접지 · 발끝 떼기로 나눔
    const out = {};
    for (const sd of ['L', 'R']) {
      const S = P.side[sd], o = P.side[sd === 'L' ? 'R' : 'L'], lr = Math.max(0.03, o.s - 0.5);
      let ho = 0.5; for (let p = S.pz; p < 0.5; p += 0.004) if (SXG.pose(P, S.off + p)[sd].phi < -1) { ho = p; break; }
      ho = Math.min(Math.max(ho, lr + 0.03), 0.47); const w = (1 - S.s) / 3;
      out[sd] = [['부하 반응기', 0, lr, 1], ['중간 지지기', lr, ho, 1], ['말기 지지기', ho, 0.5, 1], ['전유각기', 0.5, S.s, 1], ['초기 유각기', S.s, S.s + w, 0], ['중간 유각기', S.s + w, S.s + 2 * w, 0], ['말기 유각기', S.s + 2 * w, 1, 0]];
    }
    return out;
  }
  function normalBand() {                     // 이 데이터셋 정상 분류군의 무릎 각도 범위 (각자의 측정값으로 그린 곡선의 최소–최대)
    const key = state.active + ':' + (state.ranAt ? +state.ranAt : 0);
    if (anim.bandKey === key) return anim.band;
    const rs = sorted().filter(r => r.group === '정상'), lo = Array(101).fill(999), hi = Array(101).fill(-999); let n = 0;
    for (const r of rs) { const { inp, src } = gaitInput(r); if (!src.flex) continue; n++; const c = kneeCurveOf(SXG.prepare(inp)); for (const sd of ['L', 'R']) c[sd].forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); }); }
    anim.bandKey = key; anim.band = n ? { lo, hi, n } : null; return anim.band;
  }
  function pressureOf(r) {
    const z = sd => ['foot_pressure_fore', 'foot_pressure_mid', 'foot_pressure_rear'].map(k => { const v = sv(r, '스마트 인솔', k, state.day); return v && v[sd] != null ? v[sd] : null; });
    const L = z('L'), R = z('R'); return L.some(v => v != null) || R.some(v => v != null) ? { L, R } : null;
  }
  function footOutline(n = 22) {              // 발 윤곽 (u: 뒤꿈치 0 → 발끝 1, v: 바깥쪽 +, 발 길이 단위)
    const K = [[0, 0], [0.03, 0.115], [0.14, 0.15], [0.32, 0.155], [0.52, 0.17], [0.68, 0.19], [0.8, 0.175], [0.9, 0.12], [0.97, 0.03], [1, -0.07], [0.97, -0.165], [0.88, -0.2], [0.74, -0.195], [0.6, -0.155], [0.48, -0.085], [0.36, -0.07], [0.22, -0.1], [0.1, -0.125], [0.02, -0.1]];
    const out = [], m = K.length;
    for (let i = 0; i < m; i++) { const p0 = K[(i - 1 + m) % m], p1 = K[i], p2 = K[(i + 1) % m], p3 = K[(i + 2) % m]; for (let j = 0; j < n / 2; j++) { const t = j / (n / 2), t2 = t * t, t3 = t2 * t; out.push([0, 1].map(k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3))); } }
    return out;
  }
  const FOOT = footOutline();
  /* 대상자의 측정값 → 보행 재구성 준비 (탭과 무관하게 한 번) */
  function prepGait(r) {
    const { inp, src } = gaitInput(r), key = state.active + ':' + r.id + ':' + (state.ranAt ? +state.ranAt : 0);
    if (window.SXH) { const B = ((r.v3.clinical || {}).body) || {}, n = v => { const x = parseFloat(v); return isFinite(x) && x > 0 ? x : null; }, g = B.gender == null ? '' : String(B.gender).trim();
      anim.fit = SXH.setBody({ sex: /^(0|f|female|woman|여|여성)$/i.test(g) ? 'F' : /^(1|m|male|man|남|남성)$/i.test(g) ? 'M' : null, height: inp.height || null, foot: inp.foot || null, leg: inp.leg || null });
      Object.assign(inp, anim.fit.input); }
    if (anim.key !== key) { anim.P = SXG.prepare(inp); anim.key = key; anim.curve = kneeCurveOf(anim.P); anim.ph = gaitPhases(anim.P); anim.src = src; }
    const lr = (t, k, m = 1) => { const v = sv(r, t, k); return v && v.L != null && v.R != null ? { L: v.L * m, R: v.R * m } : null; };
    anim.meas = { stance: lr('보행매트', 'stance_phase_rate'), flex: lr('IMU 센서', 'knee_flexion_max'), ext: lr('IMU 센서', 'knee_extension_max') };
    anim.press = pressureOf(r); anim.bal = sv(r, '스마트 인솔', 'balance', state.day); anim.band = normalBand();
  }
  /* 정량 분석 표: 보행매트 · IMU 센서 항목을 L · R · 좌우 차 · 정상 분류군 범위와 함께 */
  function quantTable(r) {
    const rows = [];
    for (const t of ['보행매트', 'IMU 센서']) {
      const e = r.subject.sensors[t]; if (!e) { rows.push(`<tr class="na"><td>${esc(t)}</td><td colspan="4">데이터 없음</td><td><i class="src">${SENSOR_ICON[t]}</i></td></tr>`); continue; }
      const v = vals(e, 'avg');
      for (const k of Object.keys(SX.VARS)) {
        const x = v[k]; if (!x || (x.L == null && x.R == null && x.value == null)) continue;
        const u = SX.VARS[k].canon, mul = u === 'm' ? 100 : 1, pair = x.L != null || x.R != null, nb = normRange(t, k, mul);
        const vs = pair ? [{ v: x.L != null ? x.L * mul : null, c: 'L' }, { v: x.R != null ? x.R * mul : null, c: 'R' }] : [{ v: x.value * mul, c: 'm' }];
        const diff = pair && x.L != null && x.R != null ? Math.abs(x.L - x.R) * mul : null;
        rows.push(`<tr><td>${esc(SX.VARS[k].term)} <small>${esc(dunit(u))}</small></td>${pair ? `<td class="mono cL">${disp(x.L, u)}</td><td class="mono cR">${disp(x.R, u)}</td>` : `<td class="mono c2" colspan="2">${disp(x.value, u)}</td>`}<td class="mono dif">${diff == null ? '' : f(diff, diff < 10 ? 1 : 0)}</td><td class="rbc">${rangeBar(vs, nb, null, false)}</td><td><i class="src">${SENSOR_ICON[t]}</i></td></tr>`);
      }
    }
    return `<table class="qt"><thead><tr><th>항목</th><th class="cL">L</th><th class="cR">R</th><th>좌우 차</th><th>정상 분류군 범위</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  }
  /* 사람 모형에 반영한 신체 정보 */
  function bodyLine(fit) {
    const u = fit.used, on = [], off = [];
    (u.sex ? on : off).push(u.sex ? `성별 ${u.sex === 'F' ? '여성' : '남성'}` : '성별');
    (u.height ? on : off).push(u.height ? `키 ${f(u.height * 100, 0)} cm` : '키');
    (u.foot ? on : off).push(u.foot ? `발 사이즈 ${f(u.foot * 1000, 0)} mm` : '발 사이즈');
    (u.leg ? on : off).push(u.leg ? `다리 길이 L ${f(u.leg.L * 1000, 0)} · R ${f(u.leg.R * 1000, 0)} mm` : '다리 길이');
    return `<div class="gbody">${on.map(x => `<span>${esc(x)}</span>`).join('')}${off.length ? `<em>값 없음 — 표준 체형: ${esc(off.join(' · '))}</em>` : ''}</div>`;
  }
  /* 측정값: 지지기 · 유각기 (보행매트) */
  function phasePanel(r) {
    const st = sv(r, '보행매트', 'stance_phase_rate'), sw = sv(r, '보행매트', 'swing_phase_rate'), ds = sv(r, '보행매트', 'double_support_time'), T = k => SX.VARS[k].term, head = `<div class="gp-h"><b>지지기 · 유각기</b><i class="src">MT</i></div>`;
    if (!st || st.L == null || st.R == null) return `<div class="gp">${head}<div class="empty sm">보행매트 데이터 없음</div></div>`;
    const nb = normRange('보행매트', 'stance_phase_rate', 1);
    const row = sd => { const a = st[sd], b = sw && sw[sd] != null ? sw[sd] : 100 - a, w = a / (a + b) * 100;
      return `<div class="phb"><b class="c${sd}">${sd}</b><div class="pb-bar"><span class="pb-s ${sd} st" style="width:${w.toFixed(2)}%"><small>지지기</small><b>${f(a, 1)}</b>%</span><span class="pb-s ${sd} sw" style="width:${(100 - w).toFixed(2)}%"><small>유각기</small><b>${f(b, 1)}</b>%</span>${nb ? `<i class="pb-nb" style="left:${nb.lo.toFixed(2)}%;width:max(3px,${(nb.hi - nb.lo).toFixed(2)}%)"></i>` : ''}</div></div>`; };
    const u = dunit(SX.VARS.double_support_time.canon);
    return `<div class="gp">${head}${row('L')}${row('R')}<dl class="gfacts">
      <div><dt>${esc(T('stance_phase_rate'))} 좌우 차</dt><dd>${f(Math.abs(st.L - st.R), 1)}</dd></div>
      ${ds && ds.L != null ? `<div><dt>${esc(T('double_support_time'))} <small>${esc(u)}</small></dt><dd><b class="cL">L</b> ${disp(ds.L, SX.VARS.double_support_time.canon)} <b class="cR">R</b> ${disp(ds.R, SX.VARS.double_support_time.canon)}</dd></div>` : ''}
      ${nb ? `<div><dt>정상 분류군 ${nb.n}명 ${esc(T('stance_phase_rate'))}</dt><dd>${f(nb.lo, 1)} – ${f(nb.hi, 1)}</dd></div>` : ''}</dl></div>`;
  }
  /* 측정값: 무릎 최대 굴곡각 · 신전각 (IMU 센서) */
  function kneePanel(r) {
    const fx = sv(r, 'IMU 센서', 'knee_flexion_max'), ex = sv(r, 'IMU 센서', 'knee_extension_max'), T = k => SX.VARS[k].term, head = `<div class="gp-h"><b>무릎 굴곡 · 신전 각도</b><i class="src">IMU</i></div>`;
    if (!fx || fx.L == null || fx.R == null) return `<div class="gp">${head}<div class="empty sm">IMU 센서 데이터 없음</div></div>`;
    const nF = normRange('IMU 센서', 'knee_flexion_max', 1), nE = ex ? normRange('IMU 센서', 'knee_extension_max', 1) : null;
    const mx = Math.max(80, Math.ceil(Math.max(fx.L, fx.R, nF ? nF.hi : 0) / 10) * 10), X = v => (Math.min(Math.max(v, 0), mx) / mx * 100).toFixed(2), E = sd => ex && ex[sd] != null ? ex[sd] : 0;
    const band = nb => nb ? `<i class="ka-nb" style="left:${X(nb.lo)}%;width:max(3px,${(X(nb.hi) - X(nb.lo)).toFixed(2)}%)"></i>` : '';
    const row = sd => `<div class="kab"><b class="c${sd}">${sd}</b><div class="ka-tr">${band(nE)}${band(nF)}<span class="ka-bar ${sd}" style="left:${X(E(sd))}%;width:${(X(fx[sd]) - X(E(sd))).toFixed(2)}%"></span>${ex ? `<em class="lo" style="left:${X(E(sd))}%">${f(E(sd), 0)}°</em>` : ''}<em class="hi" style="left:${X(fx[sd])}%">${f(fx[sd], 0)}°</em></div></div>`;
    const ticks = []; for (let v = 0; v <= mx; v += 20) ticks.push(`<span style="left:${X(v)}%">${v}°</span>`);
    return `<div class="gp">${head}${row('L')}${row('R')}<div class="ka-ax">${ticks.join('')}</div><dl class="gfacts">
      <div><dt>${esc(T('knee_flexion_max'))} 좌우 차</dt><dd>${f(Math.abs(fx.L - fx.R), 0)}°</dd></div>
      ${ex && ex.L != null ? `<div><dt>${esc(T('knee_extension_max'))} 좌우 차</dt><dd>${f(Math.abs(ex.L - ex.R), 0)}°</dd></div><div><dt>굴곡각 − 신전각</dt><dd><b class="cL">L</b> ${f(fx.L - ex.L, 0)}° <b class="cR">R</b> ${f(fx.R - ex.R, 0)}°</dd></div>` : ''}</dl></div>`;
  }
  function gaitCard(r) {
    const P = anim.P, src = anim.src, band = anim.band, ok = window.SXH && SXH.supported(), M = anim.meas;
    // 보행 단계 띠 (보행매트 지지기 · 유각기 비율)
    const sL = P.side.L.s, sR = P.side.R.s, pv = (sd, st) => { const v = M.stance ? M.stance[sd] : P.side[sd].s * 100; return f(st ? v : 100 - v, 1); };
    const segs = { L: [[0, sL, 1], [sL, 1, 0]], R: [[0, sR - 0.5, 1], [sR - 0.5, 0.5, 0], [0.5, 1, 1]] };
    const row = sd => segs[sd].map(([a, b, st]) => `<span class="tls ${sd} ${st ? 'st' : 'sw'}" style="left:${(a * 100).toFixed(2)}%;width:${((b - a) * 100).toFixed(2)}%">${b - a > 0.2 ? `${st ? '지지기' : '유각기'} ${pv(sd, st)}%` : ''}</span>`).join('');
    const strip = `<div class="gtl"><div class="gtl-s"><b class="cL">L</b><b class="cR">R</b></div><div class="gtl-w" id="g-tlw"><div class="gtl-r">${row('L')}</div><div class="gtl-r">${row('R')}</div><i id="g-tlph"></i></div></div>`;
    // 무릎 각도 곡선 (재구성)
    const X = g => KC.x0 + KC.w * g, Y = a => KC.y0 + KC.h - Math.min(Math.max(a, 0), KC.max) / KC.max * KC.h;
    const path = a => a.map((v, i) => `${i ? 'L' : 'M'}${X(i / 100).toFixed(1)},${Y(v).toFixed(1)}`).join('');
    const grid = [0, 20, 40, 60, 80].map(v => `<line x1="${X(0)}" x2="${X(1)}" y1="${Y(v)}" y2="${Y(v)}" class="kg"/><text x="${X(0) - 7}" y="${Y(v) + 3.5}" text-anchor="end" class="kax">${v}°</text>`).join('') + [0, 25, 50, 75, 100].map(v => `<text x="${X(v / 100)}" y="${KC.y0 + KC.h + 15}" text-anchor="middle" class="kax">${v}%</text>`).join('');
    const bandP = band ? `<path d="${path(band.hi)}${band.lo.map((v, i) => `L${X((100 - i) / 100).toFixed(1)},${Y(band.lo[100 - i]).toFixed(1)}`).join('')}Z" class="kband"/>` : '';
    const pk = sd => { const a = anim.curve[sd], i = a.indexOf(Math.max(...a)); return M.flex ? `<circle cx="${X(i / 100)}" cy="${Y(a[i])}" r="3.5" class="kpk ${sd}"/><text x="${X(i / 100)}" y="${Y(a[i]) - 8}" text-anchor="middle" class="kpk-t ${sd}">${sd} ${f(M.flex[sd], 0)}°</text>` : ''; };
    const knee = `<svg class="kchart" viewBox="0 0 ${KC.x0 + KC.w + 12} ${KC.y0 + KC.h + 22}" role="img" aria-label="무릎 각도 곡선 (재구성)">${grid}${bandP}<path d="${path(anim.curve.L)}" class="kc L"/><path d="${path(anim.curve.R)}" class="kc R"/>${pk('L')}${pk('R')}
      <line id="k-ph" x1="${X(0)}" x2="${X(0)}" y1="${KC.y0}" y2="${KC.y0 + KC.h}" class="kph"/><circle id="k-dL" r="4.5" class="kd L"/><circle id="k-dR" r="4.5" class="kd R"/></svg>`;
    const lack = [['T', '보행 주기'], ['stance', '지지기 비율'], ['step', '보폭'], ['flex', '무릎 각도']].filter(x => !src[x[0]]).map(x => x[1]);
    const now = sd => `<div class="gn ${sd}"><b class="c${sd}">${sd}</b><span class="gn-st" id="g-s${sd}"></span><span class="gn-ph" id="g-p${sd}"></span><span class="gn-a"><b id="g-a${sd}"></b>°</span></div>`;
    return `<section class="card ga">
      <div class="card-h"><b>보행 재구성</b><span class="vbadge" title="측정값으로 다시 그린 동작입니다. 측정된 동작이 아닙니다.">참고</span><span class="sp"></span><button class="btn sm tog ${anim.zoom ? 'on' : ''}" data-act="g-zoom">다리 확대</button><button class="btn sm tog ${anim.joints ? 'on' : ''}" data-act="g-joints">관절 · 각도 표시</button></div>
      ${ok && anim.fit ? bodyLine(anim.fit) : ''}
      ${ok ? `<div class="gw" id="g-vid"><div class="gv-st"><canvas id="g-cv" title="오른쪽 화면은 끌어서 돌려 볼 수 있습니다. 두 번 누르면 정면." aria-label="요약 측정값으로 재구성한 보행 — 측면과 돌려 보는 시점"></canvas></div></div>` : '<div class="empty">이 브라우저에서는 3차원 보행을 그릴 수 없습니다 (WebGL 필요)</div>'}
      <div class="gctl"><button class="gcb" data-act="g-back" title="한 프레임 뒤로">⏮</button><button class="gcb pl" data-act="g-play" id="g-play" title="재생 · 멈춤">${anim.playing ? '❚❚' : '▶'}</button><button class="gcb" data-act="g-fwd" title="한 프레임 앞으로">⏭</button>
        <span class="gsp">${[0.25, 0.5, 1].map(s => `<button data-act="g-speed" data-s="${s}" class="${anim.speed === s ? 'on' : ''}">${s}×</button>`).join('')}</span><span class="sp"></span><span class="gtime mono" id="g-time"></span></div>
      ${strip}
      <div class="gq">
        <div class="gp"><div class="gp-h"><b>무릎 각도 곡선</b></div>${knee}</div>
        <div class="gp"><div class="gp-h"><b>지금 시점</b><span class="sp"></span><span class="mono muted small" id="g-pct"></span></div><div class="gnp">${now('L')}${now('R')}</div></div>
      </div>
      <p class="formula">${lack.length ? `<span class="bad">${esc(lack.join(' · '))} 측정값 없음 — 표준값으로 그림.</span> ` : ''}뼈 모형: OpenSim Gait 2392 (Delp 외) · CC BY 3.0</p></section>
    <section class="card ga">
      <div class="card-h"><b>보행 측정값</b><span class="muted small">보행매트 · IMU 센서</span><span class="sp"></span>${nbLegend()}</div>
      <div class="gm">${phasePanel(r)}${kneePanel(r)}</div>
      <div class="gm one"><div class="gp">${quantTable(r)}</div></div>
    </section>`;
  }
  function drawWalk(cv) {
    const P = anim.P, dpr = Math.min(2, window.devicePixelRatio || 1), W = cv.clientWidth, H = Math.round(Math.min(400, Math.max(250, W * (W > 700 ? 0.44 : 0.74))));
    const sig = [anim.key, W, H, anim.t.toFixed(4), anim.joints, anim.az.toFixed(3), anim.el.toFixed(3), anim.zoom].join('|'); if (cv._sig === sig) return; cv._sig = sig;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px'; }
    const gc = SXH.canvas(), st = cv.parentElement; if (gc.parentElement !== st) st.insertBefore(gc, cv); gc.style.height = H + 'px';
    const gl = SXH.render({ W, H, dpr, P, t: anim.t, split: 0.6, outline: FOOT, az: anim.az, el: anim.el, zoom: anim.zoom }); anim.wS = gl ? gl.wS : 0;
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); if (!gl) return;
    const C = SXH.C, tag = (s, x, y, al) => { ctx.font = `700 11px ${FONT}`; ctx.textAlign = al || 'left'; ctx.fillStyle = '#6F7686'; ctx.fillText(s, x, y); };
    ctx.fillStyle = '#DDE1E8'; ctx.fillRect(gl.wS - 0.5, 0, 1, H);
    tag('측면 (시상면)', 14, 22); { const d = ((anim.az * 180 / Math.PI) % 360 + 360) % 360, e = anim.el * 180 / Math.PI; tag(e > 60 ? '위에서' : d < 20 || d > 340 ? '정면 (관상면)' : Math.abs(d - 180) < 20 ? '뒤에서 (관상면)' : Math.abs(d - 90) < 20 || Math.abs(d - 270) < 20 ? '측면' : '돌려 보는 중', gl.wS + 14, 22); }
    ctx.font = `500 10.5px ${FONT}`; ctx.textAlign = 'right'; ctx.fillStyle = '#8A91A0'; if (W > 560) 
    if (!anim.joints) return;
    const seg = (pr, a, b, col, lw) => { const A = pr(a), B = pr(b); ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); };
    const dot = (pr, p, col) => { const A = pr(p); ctx.beginPath(); ctx.arc(A.x, A.y, 4, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.stroke(); };
    const clip = (x0, w, fn) => { ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w, H); ctx.clip(); fn(); ctx.restore(); };
    clip(0, gl.wS, () => { for (const sd of ['L', 'R']) { const j = gl.J[sd], col = C[sd]; ctx.globalAlpha = sd === 'L' ? 0.75 : 1; seg(gl.projS, j.hip, j.knee, col, 2); seg(gl.projS, j.knee, j.ankle, col, 2); for (const k of ['hip', 'knee', 'ankle']) dot(gl.projS, j[k], col); ctx.globalAlpha = 1; }
      for (const sd of ['L', 'R']) { const j = gl.J[sd], K = gl.projS(j.knee), s = `${sd} ${Math.round(j.angle)}°`; ctx.font = `700 11.5px ${FONT}`; const w = ctx.measureText(s).width + 12, x = sd === 'R' ? K.x + 12 : K.x - 12 - w, y = K.y - 10 + (sd === 'R' ? 9 : -9);
        ctx.fillStyle = C[sd]; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, 20, 6) : ctx.rect(x, y, w, 20); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(s, x + 6, y + 14); } });
    clip(gl.wS, W - gl.wS, () => { seg(gl.projF, gl.J.L.hip, gl.J.R.hip, '#3E4452', 2); for (const sd of ['L', 'R']) { const j = gl.J[sd]; seg(gl.projF, j.hip, j.knee, C[sd], 2); seg(gl.projF, j.knee, j.ankle, C[sd], 2); for (const k of ['hip', 'knee', 'ankle']) dot(gl.projF, j[k], C[sd]); } });
  }
  /* --- 발바닥 압력 분포 (스마트 인솔 전족부 · 중족부 · 후족부 값을 발 영역에 펼침) --- */
  const BLOBS = [ // [영역(0 전족부 · 1 중족부 · 2 후족부), u, v, σu, σv, 몫, 지지기 중 켜지는 때 a·r, 꺼지는 때 b·r2]
    [2, 0.12, 0.0, 0.075, 0.095, 1, 0, 0.05, 0.42, 0.18], [1, 0.45, 0.1, 0.13, 0.065, 1, 0.08, 0.12, 0.55, 0.2],
    [0, 0.74, -0.12, 0.06, 0.065, 0.3, 0.18, 0.2, 0.9, 0.1], [0, 0.76, 0.01, 0.06, 0.06, 0.3, 0.18, 0.2, 0.9, 0.1], [0, 0.7, 0.14, 0.055, 0.05, 0.15, 0.16, 0.2, 0.82, 0.12],
    [0, 0.93, -0.12, 0.04, 0.05, 0.18, 0.5, 0.2, 0.93, 0.07], [0, 0.9, 0.07, 0.035, 0.065, 0.07, 0.5, 0.2, 0.9, 0.08]];
  const LUT = (() => { const st = [[0, [20, 40, 120]], [0.25, [30, 140, 230]], [0.45, [40, 210, 190]], [0.62, [130, 230, 80]], [0.8, [250, 210, 40]], [1, [235, 60, 40]]], o = [];
    for (let i = 0; i < 256; i++) { const x = i / 255; let k = 0; while (k < st.length - 2 && x > st[k + 1][0]) k++; const [x0, c0] = st[k], [x1, c1] = st[k + 1], u = (x - x0) / (x1 - x0); o.push(c0.map((c, j) => Math.round(c + (c1[j] - c) * u))); } return o; })();
  const heatCv = document.createElement('canvas'); heatCv.width = 44; heatCv.height = 110;
  function drawPressure(cv) {
    const pr = anim.press, P = anim.P; if (!pr) return;
    const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, g = SXG.frac(anim.t); ctx.clearRect(0, 0, W, H);
    const hc = heatCv.getContext('2d'), img = hc.createImageData(44, 110);
    ['L', 'R'].forEach((sd, fi) => {
      const S = P.side[sd], p = SXG.frac(g - S.off), stance = p < S.s, us = p / S.s, vals = pr[sd].map(v => v || 0), mx = Math.max(1, ...vals);
      const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, actOf = b => anim.pmode === 'avg' ? 1 : stance ? sm((us - b[6]) / b[7] + (b[6] === 0 ? 1 : 0)) * (1 - sm((us - b[8]) / b[9])) : 0;
      const side = sd === 'L' ? -1 : 1, fx = 40 + fi * 140, fy = 16, fw = 100, fl = 222;
      for (let yy = 0; yy < 110; yy++) for (let xx = 0; xx < 44; xx++) {
        const u = 1 - yy / 109, v = side * (xx / 43 - 0.5) * 0.46; let s = 0;
        for (const b of BLOBS) s += vals[b[0]] / mx * b[5] / (b[0] === 0 ? 0.3 : 1) * actOf(b) * Math.exp(-0.5 * (((u - b[1]) / b[3]) ** 2 + ((v - b[2]) / b[4]) ** 2));
        const c = Math.min(1, s), o = (yy * 44 + xx) * 4, col = LUT[Math.round(c * 255)];
        img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = c < 0.04 ? 0 : Math.min(255, 60 + c * 400);
      }
      hc.putImageData(img, 0, 0);
      const pt = ([u, v]) => [fx + fw / 2 + side * v / 0.46 * fw, fy + (1 - u) * fl];
      ctx.save(); ctx.beginPath(); FOOT.forEach((k, i) => { const [x, y] = pt(k); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
      ctx.fillStyle = '#141922'; ctx.fill(); ctx.clip(); ctx.imageSmoothingEnabled = true; ctx.drawImage(heatCv, fx, fy, fw, fl); ctx.restore();
      ctx.beginPath(); FOOT.forEach((k, i) => { const [x, y] = pt(k); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath();
      ctx.strokeStyle = sd === 'L' ? '#4A78F0' : '#F0862B'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '700 13px ' + FONT; ctx.textAlign = 'center'; ctx.fillStyle = sd === 'L' ? '#2F5BD3' : '#E07A1F'; ctx.fillText(sd, fx + fw / 2, H - 6);
      if (anim.pmode === 'walk') { ctx.font = '600 10.5px ' + FONT; ctx.fillStyle = '#7A8090'; ctx.fillText(stance ? '지지기' : '유각기', fx + fw / 2, 11); }
    });
    // 압력 중심: 발마다 세 영역 값의 무게중심, 두 발 사이는 체중 분배 비율로 나눈 점 (평균 보기에서만)
    if (anim.pmode === 'avg') {
      const UC = [0.8, 0.5, 0.15], cen = {};
      ['L', 'R'].forEach((sd, fi) => { const v = pr[sd].map(x => x || 0), sum = v[0] + v[1] + v[2]; if (!sum) return; const u = (v[0] * UC[0] + v[1] * UC[1] + v[2] * UC[2]) / sum; cen[sd] = [40 + fi * 140 + 50, 16 + (1 - u) * 222]; });
      const ring = (p, r2) => { ctx.beginPath(); ctx.arc(p[0], p[1], r2, 0, 7); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.moveTo(p[0] - r2 - 3, p[1]); ctx.lineTo(p[0] + r2 + 3, p[1]); ctx.moveTo(p[0], p[1] - r2 - 3); ctx.lineTo(p[0], p[1] + r2 + 3); ctx.lineWidth = 1; ctx.stroke(); };
      if (cen.L) ring(cen.L, 5); if (cen.R) ring(cen.R, 5);
      if (cen.L && cen.R) { const b = anim.bal, k = b && b.L != null && b.R != null && b.L + b.R > 0 ? b.R / (b.L + b.R) : 0.5, m = [cen.L[0] + (cen.R[0] - cen.L[0]) * k, cen.L[1] + (cen.R[1] - cen.L[1]) * k];
        ctx.setLineDash([3, 3]); ctx.strokeStyle = '#9AA3B2'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cen.L[0], cen.L[1]); ctx.lineTo(cen.R[0], cen.R[1]); ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(m[0], m[1], 5, 0, 7); ctx.fillStyle = '#12151C'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); }
    }
    // 색 막대
    const gx = W - 14; for (let i = 0; i < 120; i++) { const c = LUT[Math.round((1 - i / 119) * 255)]; ctx.fillStyle = `rgb(${c})`; ctx.fillRect(gx, 30 + i, 6, 1); }
    ctx.font = '500 9.5px ' + FONT; ctx.fillStyle = '#7A8090'; ctx.textAlign = 'right'; ctx.fillText('높음', gx + 6, 26); ctx.fillText('낮음', gx + 6, 162);
    ctx.textAlign = 'left';
  }
  function drawGait() {
    const P = anim.P; if (!P) return;
    const cv = document.getElementById('g-cv');
    if (cv && window.SXH) {
      drawWalk(cv);
      const g = SXG.frac(anim.t), q = SXG.pose(P, g), set = (id, o) => { const e = document.getElementById(id); if (e) for (const k in o) e.setAttribute(k, o[k]); }, txt = (id, s) => { const e = document.getElementById(id); if (e && e.textContent !== s) e.textContent = s; };
      const ph = document.getElementById('g-tlph'); if (ph) ph.style.left = (g * 100).toFixed(2) + '%';
      const x = KC.x0 + KC.w * g; set('k-ph', { x1: x, x2: x });
      for (const sd of ['L', 'R']) { const p = SXG.frac(g - P.side[sd].off), a = anim.ph[sd].find(z => p >= z[1] && p < z[2]);
        set('k-d' + sd, { cx: x, cy: KC.y0 + KC.h - Math.min(Math.max(q[sd].angle, 0), KC.max) / KC.max * KC.h }); txt('g-a' + sd, String(Math.round(q[sd].angle))); txt('g-p' + sd, a ? a[0] : ''); txt('g-s' + sd, q[sd].stance ? '지지기' : '유각기'); const se = document.getElementById('g-s' + sd); if (se) se.className = 'gn-st ' + sd + (q[sd].stance ? ' st' : ' sw'); }
      txt('g-time', `보행 주기 1회 ${P.T.toFixed(2)} s 중 ${(g * P.T).toFixed(2)} s · ${String(Math.round(g * 100)).padStart(2, ' ')}%`); txt('g-pct', `보행 주기 ${Math.round(g * 100)}%`);
    }
    const pc = document.getElementById('g-pcv'); if (pc) drawPressure(pc);
  }
  function tick(ts) {
    requestAnimationFrame(tick);
    const dt = Math.min(0.1, (ts - anim.last) / 1000 || 0); anim.last = ts;
    if (!anim.P || document.hidden) return;
    if (document.getElementById('g-cv') ? anim.playing : !REDUCED && document.getElementById('g-pcv')) anim.t += dt / anim.P.T * (document.getElementById('g-cv') ? anim.speed : 0.6);
    drawGait();
  }
  function gaitSeek(clientX) {
    const el = document.getElementById('g-tlw'); if (!el) return; const rc = el.getBoundingClientRect();
    anim.t = Math.floor(anim.t) + Math.min(0.999, Math.max(0, (clientX - rc.left) / rc.width)); setPlaying(false); drawGait();
  }
  function setPlaying(v) { anim.playing = v; const b = document.getElementById('g-play'); if (b) b.textContent = v ? '❚❚' : '▶'; }

  function vals(e, day) {
    if (!e.periodic) return e.vars;
    if (day !== 'avg' && e.periods[day]) return e.periods[day].vars;
    const m = {}; for (const key of Object.keys(SX.VARS)) { const ps = e.periods.map(p => p.vars[key]).filter(Boolean); if (ps.length) m[key] = { L: SX.mean(ps.map(x => x.L)), R: SX.mean(ps.map(x => x.R)), value: SX.mean(ps.map(x => x.value)) }; }
    return m;
  }
  function disp(v, u) { if (v == null || !isFinite(v)) return '—'; return u === 'm' ? f(v * 100, 1) : u === 'm/s' || u === 's' ? f(v, 2) : f(v, 1); }
  const dunit = u => u === 'm' ? 'cm' : u;
  /* --- 오른쪽: 메타 · 라벨 --- */
  function metaPane() {
    const r = subj(state.sel); if (!r) return '<aside class="pane meta"></aside>';
    const cl = r.v3.clinical || { body: {} }, B = cl.body || {};
    const sex = B.gender == null ? null : ({ '0': '여성', '1': '남성' }[B.gender] || B.gender);
    const body = [['성별', sex], ['연령', B.age, '세'], ['키', B.height, 'cm'], ['몸무게', B.weight, 'kg'], ['BMI', B.bmi], ['발 사이즈', B.foot_size, 'mm'], ['다리 길이 L', B.leg_length_L, 'mm'], ['다리 길이 R', B.leg_length_R, 'mm']].filter(x => x[1] != null && x[1] !== '');
    const chk = n => r.v3.checks.find(x => x.name === n);
    const crow = (n, val) => { const c = chk(n); return `<div class="kvr"><dt>${esc(n)}</dt><dd>${esc(val ?? '—')}</dd></div>`; };
    return `<aside class="pane meta">
      <div class="label-card ${gcls(r.group)}"><small>질환 분류 라벨</small><b>${esc(r.label ?? '—')}</b><span>${esc(r.group || '질환 분류군 없음')}</span></div>

      <section class="mc" id="sec-v3"><div class="mc-h">임상 정보</div>
        <dl>${crow('증상 정보', cl.symptom)}${crow('진단 텍스트', cl.diagnosisText)}${crow('질환 부위', cl.region)}<div class="kvr"><dt>병변 측</dt><dd>${esc(cl.side ?? '—')}</dd></div><div class="kvr"><dt>condition</dt><dd>${esc(cl.condition ?? '—')}</dd></div></dl>
        ${r.v3.checks.filter(x => x.name.startsWith('질환 분류 라벨')).map(x => `<p class="${x.ok === false ? 'bad' : 'muted'} small">${esc(x.name)}: ${esc(x.actual)}</p>`).join('')}
        ${r.v3.notes.length ? `<p class="note">한글 복원 ${r.v3.notes.length}건</p>` : ''}</section>
      <section class="mc"><div class="mc-h">신체 정보</div><div class="bodyg">${body.map(x => `<div><span>${esc(x[0])}</span><b>${esc(x[1])}${x[2] ? `<small> ${x[2]}</small>` : ''}</b></div>`).join('') || '<span class="muted">없음</span>'}</div></section>
      ${auxBlock(r)}</aside>`;
  }
  function auxBlock(r) {
    const a = (r.v3.aux || []).filter(x => x.value != null && x.ref != null); if (!a.length) return '';
    return `<details class="mc"><summary class="mc-h">보조 지표</summary><table class="t mini">${a.map(x => `<tr><td>${esc(x.term)}<small>${esc(x.sensor)}</small></td><td class="mono">${f(x.value, 2)}</td><td class="mono muted">${f(x.ref, 2)}</td><td class="${x.oaLike ? 'hi' : 'muted'}">${x.dir > 0 ? '▲' : x.dir < 0 ? '▼' : '='}</td></tr>`).join('')}</table></details>`;
  }
  const chip = v => `<span class="v ${vc(v)}">${vi(v)} ${esc(v)}</span>`;
  function chart(v2) {
    const ser = v2.gc.series, W = 560, H = 150, P = { l: 30, r: 8, t: 10, b: 18 };
    const vals = ser.map(x => x.value).filter(v => v != null && isFinite(v));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (v2.range) { lo = Math.min(lo, v2.range[0]); hi = Math.max(hi, v2.range[1]); }
    const pad = (hi - lo) * .1 || .2; lo -= pad; hi += pad;
    const X = i => P.l + (ser.length === 1 ? (W - P.l - P.r) / 2 : i * (W - P.l - P.r) / (ser.length - 1));
    const Y = v => P.t + (hi - v) / (hi - lo) * (H - P.t - P.b);
    const raw = (hi - lo) / 4, p10 = Math.pow(10, Math.floor(Math.log10(raw))), step = (raw / p10 < 1.5 ? 1 : raw / p10 < 3 ? 2 : raw / p10 < 7 ? 5 : 10) * p10;
    const flags = new Set((v2.timeseries ? v2.timeseries.flags : []).map(q => q.index)), bad = v2.verdict === SX.FAIL;
    let s = `<svg class="chart" preserveAspectRatio="xMinYMid meet" viewBox="0 0 ${W} ${H}" role="img" aria-label="측정 기간별 보행 주기">`;
    if (v2.range) s += `<rect x="${P.l}" y="${Y(v2.range[1])}" width="${W - P.l - P.r}" height="${Y(v2.range[0]) - Y(v2.range[1])}" fill="#E6EDF8"/>`;
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="rgba(17,20,28,.07)"/><text x="${P.l - 5}" y="${Y(t) + 3.5}" text-anchor="end">${t.toFixed(step < .1 ? 2 : 1)}</text>`;
    ser.forEach((x, i) => { s += `<text x="${X(i)}" y="${H - 4}" text-anchor="middle">${esc(x.label.replace('Day ', 'D'))}</text>`; });
    if (v2.mean != null) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v2.mean)}" y2="${Y(v2.mean)}" stroke="${bad ? '#C0283F' : '#3E4452'}" stroke-dasharray="5 4"/>`;
    const pts = ser.map((x, i) => x.value == null ? null : `${X(i)},${Y(x.value)}`).filter(Boolean);
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="#12151C" stroke-width="2" stroke-linejoin="round"/>`;
    ser.forEach((x, i) => { if (x.value == null) return; const b = flags.has(i), on = state.day === i; s += `<circle cx="${X(i)}" cy="${Y(x.value)}" r="${b || on ? 5 : 3}" fill="${b ? '#C0283F' : on ? '#2F5BD3' : '#fff'}" stroke="${b ? '#C0283F' : on ? '#2F5BD3' : '#12151C'}" stroke-width="1.5"/>`; });
    return s + '</svg>';
  }

  /* ============ 창 (검증 요약 · 데이터셋 · 기준) ============ */
  function modal(o) {
    const body = { summary: mSummary, data: mData, criteria: mCriteria, check: () => checkPane(subj(state.sel)) }[state.modal](o);
    const title = { summary: '검증 요약', data: '데이터셋', criteria: '기준', check: `검증 근거 · ${esc(state.sel)}` }[state.modal];
    return `<div class="scrim" data-act="close-modal"></div><div class="modal ${state.modal}" role="dialog"><div class="m-h"><b>${title}</b><span class="sp"></span>${state.modal === 'criteria' ? critActions() : ''}<button class="x" data-act="close-modal">✕</button></div><div class="m-b">${body}</div></div>`;
  }
  function mSummary(o) {
    const s = o.summary, t = s.subjects || 1, pct = n => Math.round(n / t * 100);
    const bars = K.map(k => { const c = s[k]; return `<div class="ibar"><span class="ino s">${NO[k]}</span><b>${esc(SX.ITEMS[k].name)}</b><span class="bar"><i style="width:${c[SX.PASS] / t * 100}%;background:${COLOR.p}"></i><i style="width:${c[SX.FAIL] / t * 100}%;background:${COLOR.f}"></i><i style="width:${c[SX.NA] / t * 100}%;background:${COLOR.n}"></i></span><span class="cnt">적합 ${c[SX.PASS]}${c[SX.FAIL] ? ` · <em class="bad">부적합 ${c[SX.FAIL]} · ${esc(SX.ITEMS[k].cause)}</em>` : ''}${c[SX.NA] ? ` · 판정 불가 ${c[SX.NA]}` : ''}</span></div>`; }).join('');
    const rows = sorted().map(r => `<tr class="r" data-sel="${esc(r.id)}"><td class="id">${esc(r.id)}</td><td><span class="lab-c sm ${gcls(r.group)}"><code>${esc(r.label ?? '—')}</code>${esc(r.group || '—')}</span></td>${K.map(k => `<td class="c"><span class="dot ${vc(r[k].verdict)}">${vi(r[k].verdict)}</span></td>`).join('')}<td>${r.causes.map(c => `<span class="cause">${esc(c)}</span>`).join(' ') || '<span class="muted">—</span>'}</td><td><span class="st ${r.status === '활용 가능 대상' ? 'ok' : 'no'}">${esc(r.status)}</span></td></tr>`).join('');
    return `<div class="tiles"><div class="tile"><b>${s.subjects}</b><span>대상자</span></div><div class="tile ok"><b>${s.usable}<small>${pct(s.usable)}%</small></b><span>활용 가능 대상</span></div><div class="tile no"><b>${s.review}<small>${pct(s.review)}%</small></b><span>재검토 대상</span></div></div>
      <div class="box">${bars}</div>
      <div class="box"><div class="tw"><table class="t"><thead><tr><th>대상자 식별자</th><th>질환 분류 라벨</th>${K.map(k => `<th class="c" title="${esc(SX.ITEMS[k].name)}">${SYM[k]}</th>`).join('')}<th>부적합 원인 유형</th><th>구분</th></tr></thead><tbody>${rows}</tbody></table></div></div>
      <div class="m-f"><button class="btn" data-act="list-review">재검토 대상 목록</button><button class="btn" data-act="list-usable">활용 가능 대상 목록</button><button class="btn dark" data-act="csv">검증 결과 CSV</button></div>`;
  }
  function mData(o) {
    const ok = o.log.filter(l => l.status === 'ok'), bad = o.log.filter(l => l.status !== 'ok'), rep = ok.filter(l => l.repaired && l.repaired.length).length;
    const tabs = [['subjects', '대상자 × 센서 유형'], ['files', `파일 ${o.log.length}`], ['map', '데이터셋별 설정']];
    let body = '';
    if (state.mtab === 'subjects') body = `<table class="t"><thead><tr><th>대상자 식별자</th>${SENSORS.map(t => `<th>${esc(t)}</th>`).join('')}<th>라벨링 데이터</th></tr></thead><tbody>${sorted().map(r => `<tr class="r" data-sel="${esc(r.id)}"><td class="id">${esc(r.id)}</td>${SENSORS.map(t => { const e = r.subject.sensors[t]; return e ? `<td class="mono"><span class="ok-i">✓</span> ${esc(e.idRaw)}${e.periodic ? ` <span class="muted">· ${e.periods.length}기간</span>` : ''}</td>` : '<td class="cell-miss">없음</td>'; }).join('')}<td class="mono">${r.subject.clinical.length}</td></tr>`).join('')}</tbody></table>`;
    if (state.mtab === 'files') body = `<table class="t"><thead><tr><th>파일</th><th>센서 유형</th><th>대상자 식별자</th><th>내용</th><th>상태</th></tr></thead><tbody>${o.log.slice().sort((a, b) => (a.status === 'ok') - (b.status === 'ok')).map(l => `<tr><td class="mono">${esc(l.file)}</td><td>${esc(l.sensor || '—')}</td><td class="mono">${esc(l.id || (l.subjects != null ? `${l.subjects}명` : '—'))}</td><td class="mono">${l.periods ? `측정 기간 ${l.periods}` : l.rows != null ? `${l.rows}행` : '—'}</td><td>${l.status === 'ok' ? (l.repaired && l.repaired.length ? '<span class="st warn">한글 복원</span>' : '<span class="st ok">정상</span>') : `<span class="st no">${esc(l.msg || '오류')}</span>`}</td></tr>`).join('')}</tbody></table>`;
    if (state.mtab === 'map') body = mappingTable(o.dataset);
    return `<div class="sumline"><span>대상자 <b>${o.summary.subjects}</b></span><span>파일 <b>${ok.length}</b></span><span class="${bad.length ? 'bad' : ''}">읽기 오류 <b>${bad.length}</b></span><span class="${rep ? 'warn' : ''}">한글 복원 <b>${rep}</b></span><span>데이터셋별 설정 <b>${esc(o.dataset.name)}</b></span></div>${cur().note ? `<p class="muted small" style="margin:0">${esc(cur().note)}</p>` : ''}
      <div class="seg mt">${tabs.map(([k, t]) => `<button data-mtab="${k}" class="${state.mtab === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="box"><div class="tw">${body}</div></div>
      <div class="m-f">${state.mtab === 'map' ? '<button class="btn" data-act="dl-ds">데이터셋별 설정 JSON</button>' : ''}<button class="btn" data-act="remove-set">이 데이터셋 지우기</button></div>`;
  }
  function mappingTable(ds) {
    const term = { label: '질환 분류 라벨', side: '병변 측', region: '질환 부위', diagnosisText: '진단 텍스트', symptom: '증상 정보', condition: 'condition' };
    const rows = [];
    if (ds.format === 'json-per-sensor') {
      rows.push(['대상자 식별자', '공통', ds.subjectId, '']);
      for (const [k, p] of Object.entries(ds.clinical)) if (k !== 'body') rows.push([term[k] || k, '라벨링 데이터', p, '']);
      for (const s of ds.sensors) for (const [k, v] of Object.entries(s.vars)) rows.push([SX.VARS[k].term, s.type, `${s.values}${s.periods ? '.day_*' : ''}.${v.path}${v.sides ? '.L/R' : ''}`, v.unit]);
    } else {
      for (const t of ds.tables) {
        if (t.role === 'clinical') { rows.push(['대상자 식별자', t.file, t.id, '']); for (const k of ['label', 'symptom', 'diagnosisText', 'region', 'side']) rows.push([term[k], t.file, t[k], '']); }
        else for (const [k, v] of Object.entries(t.vars)) rows.push([SX.VARS[k].term, `${t.type} · ${t.file}`, v.cols ? v.cols.join(' / ') : v.col, v.unit]);
      }
    }
    const lm = Object.entries(ds.labelMap).map(([a, b]) => `${a} → ${b}`).join(' · ');
    return `<table class="t"><thead><tr><th>명세서 용어</th><th>센서 유형</th><th>파일 속 항목</th><th>단위</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="mono">${esc(r[2])}</td><td class="mono">${esc(r[3])}</td></tr>`).join('')}<tr><td>질환 분류군</td><td>질환 분류 라벨</td><td class="mono">${esc(lm)}</td><td></td></tr></tbody></table>`;
  }
  const critActions = () => state.edit ? '<button class="btn sm" data-act="reset">기본값</button><button class="btn sm" data-act="cancel">취소</button><button class="btn sm dark" id="btn-save" data-act="apply">저장</button>'
    : `<span class="tag ${state.criteria.name.includes('조정') ? 'warn' : ''}">${state.criteria.name.includes('조정') ? '조정함' : '기본값'}</span><button class="btn sm dark" data-act="edit">편집</button>`;
  function mCriteria() {
    const c = state.criteria, E = state.edit, groups = Object.keys(c.groups), G = groups.length;
    const set = cur(), labelMap = set ? set.out.dataset.labelMap : SX.DATASETS['nia2025-json'].labelMap;
    const allSensors = [...new Set(c.requiredSensors.concat(SENSORS, set ? set.out.results.flatMap(r => Object.keys(r.subject.sensors)) : []))];
    const sensorCell = (key, list) => E ? allSensors.map(t => `<label class="ck"><input type="checkbox" data-${key}="${esc(t)}" ${list.includes(t) ? 'checked' : ''}>${esc(t)}</label>`).join('') : esc(list.join(' · ') || '—');
    const words = (g, k) => { const v = c.groups[g][k]; return E ? `<input class="in" data-kw="${esc(g)}" data-k="${k}" value="${esc(v.join(', '))}" placeholder="없음">` : (v.length ? v.map(x => `「${esc(x)}」`).join(' ') : '<span class="muted">—</span>'); };
    const row = (no, name, cells, src) => `<tr><td class="c-no"><span class="ino s">${no}</span></td><td class="c-name">${name}</td>${cells}<td class="c-src">${src}</td></tr>`;
    const span = html => `<td colspan="${G}">${html}</td>`;
    const per = fn => groups.map(g => `<td>${fn(g)}</td>`).join('');
    const rows = [
      row(1, '비교할 센서 유형', span(sensorCell('req', c.requiredSensors)), '명세서'),
      row(2, '보행 주기 산출 센서 유형', span(sensorCell('gis', c.gaitIndexSensors || [])), '검사 기준서'),
      row(2, '참조 범위 (s)', per(g => { const r = c.groups[g].gaitCycleRange; return E ? `<span class="rng"><input class="in num" type="number" step="0.001" data-g="${esc(g)}" data-i="0" value="${r[0]}"> – <input class="in num" type="number" step="0.001" data-g="${esc(g)}" data-i="1" value="${r[1]}"></span>` : `<span class="mono">${f(r[0])} – ${f(r[1])}</span>`; }), 'Sun 2017 · Mean ± 3SD'),
      row(2, '시계열적 일관성 · 허용 변화량 (s)', span(E ? `<input class="in num" type="number" step="0.1" id="c-ts" value="${c.timeseriesMaxChange ?? ''}">` : `<span class="mono">${c.timeseriesMaxChange ?? '—'}</span>`), '실시예 · 기본값'),
      row(2, '센서 유형 간 보행 측정값 · 허용 편차 (%)', span(E ? `<input class="in num" type="number" step="1" id="c-cs" value="${c.crossSensorTolerancePct ?? ''}" placeholder="참고">` : (c.crossSensorTolerancePct == null ? '<span class="muted">참고만</span>' : `<span class="mono">${c.crossSensorTolerancePct}</span>`)), '실시예'),
      row(3, '질환 분류 라벨', per(g => `<span class="mono">${esc(Object.entries(labelMap).filter(([, v]) => v === g).map(([k]) => k).join(', ') || '—')}</span>`), '데이터셋별 설정'),
      row(3, '증상 정보', per(g => { const v = c.groups[g].symptom; return E ? `<select class="in" data-sym="${esc(g)}"><option value="present" ${v === 'present' ? 'selected' : ''}>있음</option><option value="absent" ${v === 'absent' ? 'selected' : ''}>없음</option></select>` : (v === 'present' ? '있음' : '없음'); }), '검사 기준서'),
      row(3, '진단 텍스트 · 포함', per(g => words(g, 'dxMustContain')), '검사 기준서'),
      row(3, '진단 텍스트 · 제외', per(g => words(g, 'dxMustNotContain')), '검사 기준서'),
      row(3, '질환 부위', per(g => { const v = c.groups[g].region; const t = v === 'absent' ? '없음' : (v || []).join(', '); return E ? `<input class="in" data-reg="${esc(g)}" value="${esc(t)}">` : esc(t); }), '검사 기준서'),
    ].join('');
    return `<p class="muted small" style="margin:0 0 10px">${esc(c.name)} · 저장하면 불러온 데이터셋을 모두 다시 판정</p><div class="box"><div class="tw"><table class="t rule ${E ? 'editing' : ''}"><thead><tr><th></th><th>기준</th>${groups.map(g => `<th><span class="lab-c ${gcls(g)}">${esc(g)}</span></th>`).join('')}<th>근거</th></tr></thead><tbody>${rows}</tbody></table></div></div>
      <p class="muted small">Sun J, et al. Gait &amp; Posture 58 (2017) 319–324</p>`;
  }
  function collectCrit() {
    const c = SX.clone(state.criteria); let ok = true;
    document.querySelectorAll('input[data-g]').forEach(i => { i.classList.remove('err'); const v = parseFloat(i.value); if (isFinite(v)) c.groups[i.dataset.g].gaitCycleRange[+i.dataset.i] = v; else { ok = false; i.classList.add('err'); } });
    for (const [g, v] of Object.entries(c.groups)) if (v.gaitCycleRange[0] >= v.gaitCycleRange[1]) { ok = false; document.querySelectorAll(`input[data-g="${CSS.escape(g)}"]`).forEach(i => i.classList.add('err')); }
    document.querySelectorAll('input[data-kw]').forEach(i => { c.groups[i.dataset.kw][i.dataset.k] = i.value.split(',').map(x => x.trim()).filter(Boolean); });
    document.querySelectorAll('select[data-sym]').forEach(i => { c.groups[i.dataset.sym].symptom = i.value; });
    document.querySelectorAll('input[data-reg]').forEach(i => { const v = i.value.trim(); c.groups[i.dataset.reg].region = !v || v === '없음' ? 'absent' : v.split(',').map(x => x.trim()).filter(Boolean); });
    const req = [...document.querySelectorAll('input[data-req]')].filter(i => i.checked).map(i => i.dataset.req); if (req.length) c.requiredSensors = req; else ok = false;
    c.gaitIndexSensors = [...document.querySelectorAll('input[data-gis]')].filter(i => i.checked).map(i => i.dataset.gis);
    const ts = parseFloat(($('#c-ts') || {}).value); c.timeseriesMaxChange = isFinite(ts) ? ts : null;
    const cs = parseFloat(($('#c-cs') || {}).value); c.crossSensorTolerancePct = isFinite(cs) ? cs : null;
    const base = SX.CRITERIA['nia2025-knee-oa'];
    c.name = JSON.stringify({ ...c, name: '' }) !== JSON.stringify({ ...base, name: '' }) ? base.name + ' (조정함)' : base.name;
    return { c, ok };
  }
  function updateImpact() {
    const b = $('#btn-save'); if (!b) return;
    const { c, ok } = collectCrit();
    if (!ok) { b.disabled = true; b.textContent = '저장 · 값 확인'; return; }
    b.disabled = false;
    const set = cur(); if (!set) { b.textContent = '저장'; return; }
    try { const n = runSet(set, c).summary.review, o = set.out.summary.review; b.textContent = n === o ? `저장 · 재검토 대상 ${o} 그대로` : `저장 · 재검토 대상 ${o} → ${n}`; } catch (e) { b.textContent = '저장'; }
  }
  function applyCrit() { const { c, ok } = collectCrit(); if (!ok) return; state.criteria = c; state.edit = false; rerunAll(); render(); toast(state.sets.length ? '저장 · 다시 판정함' : '저장함'); }

  /* ============ 내보내기 ============ */
  function download(name, text, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
  const inspector = () => state.user ? state.user.name + (state.user.org ? ` (${state.user.org})` : '') : '';
  function exportCSV() { const o = out(); if (!o) return; download(`StrideX-QC_results_${stamp()}.csv`, SX.toCSV(o, { inspector: inspector(), time: (state.ranAt || new Date()).toLocaleString('ko-KR') }), 'text/csv'); toast('검증 결과 CSV 내려받음'); }
  function exportList(status, tag) {
    const rs = sorted().filter(r => r.status === status), q = x => /[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x;
    const lines = ['﻿대상자 식별자,질환 분류 라벨,질환 분류군,부적합 원인 유형,검수자', ...rs.map(r => [r.id, r.label ?? '', r.group ?? '', r.causes.join(' / '), inspector()].map(q).join(','))];
    download(`StrideX-QC_${tag}_${stamp()}.csv`, lines.join('\r\n'), 'text/csv'); toast(`${status} ${rs.length}명 내려받음`);
  }
  let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2200); }

  /* ============ 이벤트 ============ */
  async function onFiles(list) { const files = await readFileList(list); addSet(files, `불러온 데이터 ${state.sets.length + 1}`); }
  function startSession(u) { state.user = u; if (!u.admin) store.set('user', u); render(); }
  /* 관리자 로그인: 서버가 계정으로 막아 둔 폴더(ADMIN_DIR)의 manifest.json을 읽을 수 있으면 통과, 거기 적힌 데이터셋을 불러옴.
     계정 확인은 서버가 함 — 이 파일에는 계정도 비밀번호도 없고, 입력한 값은 이 탭이 열려 있는 동안 메모리에만 둠 */
  const ADMIN_DIR = 'private/';
  async function adminLogin(id, pw) {
    const auth = 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode(id + ':' + pw))), get = p => fetch(ADMIN_DIR + p, { headers: { Authorization: auth }, credentials: 'omit', cache: 'no-store' });
    let res; try { res = await get('manifest.json'); } catch (e) { return '서버에 연결할 수 없습니다'; }
    if (res.status === 401 || res.status === 403) return '계정 또는 비밀번호가 맞지 않습니다';
    if (!res.ok) return '이 주소에서는 로그인할 수 없습니다';
    let man; try { man = await res.json(); } catch (e) { return 'manifest.json을 읽을 수 없습니다'; }
    startSession({ name: id, org: '', admin: true });
    for (const ds of man.datasets || []) { const files = [];
      for (const f of ds.files || []) { if (!/\.(json|csv)$/i.test(f)) continue; try { const r = await get(f.split('/').map(encodeURIComponent).join('/')); if (r.ok) files.push({ name: f, text: await r.text() }); } catch (e) { /* 건너뜀 */ } }
      if (files.length) addSet(files, ds.title || '관리자 데이터'); }
    if (!state.sets.length) toast('관리자 폴더에 불러올 데이터셋이 없습니다');
    return '';
  }
  function bind() {
    /* Login = ID · Password. 계정 확인은 서버가 함 — 통과하면 관리자 데이터를 불러옴 */
    document.addEventListener('submit', e => { if (e.target.id !== 'login') return; e.preventDefault(); const f = e.target, fd = new FormData(f); const id = String(fd.get('uid') || '').trim(), pw = String(fd.get('pw') || ''); if (!id || !pw) return;
      const btn = f.querySelector('[type=submit]'), err = $('#lg-err'); btn.disabled = true; err.hidden = true;
      adminLogin(id, pw).then(msg => { if (!msg) return; btn.disabled = false; err.textContent = msg; err.hidden = false; f.elements.pw.value = ''; f.elements.pw.focus(); }); });
    document.addEventListener('click', e => {
      const t = e.target;
      document.querySelectorAll('.menu.open').forEach(m => { if (!m.contains(t)) m.classList.remove('open'); });
      const act = t.closest('[data-act]');
      if (act) {
        const a = act.dataset.act;
        if (a === 'open-menu') { act.parentElement.classList.toggle('open'); return; }
        act.closest('.menu') && act.closest('.menu').classList.remove('open');
        const onOnly = sel => document.querySelectorAll(sel).forEach(b => b.classList.toggle('on', b === act));
        if (a === 'g-play') { setPlaying(!anim.playing); return; }
        if (a === 'g-back' || a === 'g-fwd') { setPlaying(false); anim.t = Math.max(0, anim.t + (a === 'g-fwd' ? 1 : -1) / 50); drawGait(); return; }
        if (a === 'g-speed') { anim.speed = +act.dataset.s; onOnly('[data-act=g-speed]'); return; }
        if (a === 'g-zoom') { anim.zoom = !anim.zoom; act.classList.toggle('on', anim.zoom); drawGait(); return; }
        if (a === 'g-joints') { anim.joints = !anim.joints; act.classList.toggle('on', anim.joints); drawGait(); return; }
        if (a === 'g-pmode') { anim.pmode = act.dataset.m; onOnly('[data-act=g-pmode]'); drawGait(); return; }
        if (a === 'guest') { startSession({ name: '둘러보기', org: '' }); demo('sample'); }
        if (a === 'logout') { state.user = null; state.sets = []; state.active = -1; state.modal = null; render(); }
        if (a === 'ds-rename') { state.rename = +act.dataset.i; state.del = null; render(); const el = $('#ds-in'); if (el) { el.focus(); el.select(); } return; }
        if (a === 'ds-del') { state.del = +act.dataset.i; render(); return; }
        if (a === 'ds-del-no') { state.del = null; render(); return; }
        if (a === 'ds-del-ok') { const i = +act.dataset.i; state.sets.splice(i, 1); state.del = null; state.active = state.sets.length ? Math.min(state.active > i ? state.active - 1 : state.active, state.sets.length - 1) : -1; state.q = ''; state.day = 'avg'; state.sel = out() ? (sorted()[0] || {}).id : null; render(); return; }
        if (a === 'files') $('#in-files').click();
        if (a === 'folder') $('#in-folder').click();
        if (a === 'csv') exportCSV();
        if (a === 'list-review') exportList('재검토 대상', 'review');
        if (a === 'list-usable') exportList('활용 가능 대상', 'usable');
        if (a === 'close-modal') { state.modal = null; state.edit = false; render(); }
        if (a === 'edit') { state.edit = true; render(); }
        if (a === 'cancel') { state.edit = false; render(); }
        if (a === 'apply') applyCrit();
        if (a === 'reset') { state.criteria = SX.clone(SX.CRITERIA['nia2025-knee-oa']); state.edit = false; rerunAll(); render(); toast('기본값 · 다시 판정함'); }
        if (a === 'remove-set') { state.sets.splice(state.active, 1); state.active = state.sets.length - 1; state.modal = null; state.sel = out() ? sorted()[0].id : null; render(); toast('데이터셋을 지웠습니다'); }
        if (a === 'dl-ds') download(`stridex_dataset_${out().dataset.id}.json`, JSON.stringify(out().dataset, null, 2), 'application/json');
        return;
      }
      const dm = t.closest('[data-demo]'); if (dm) { dm.closest('.menu') && dm.closest('.menu').classList.remove('open'); return demo(dm.dataset.demo); }
      const md = t.closest('[data-modal]'); if (md && !md.disabled) { state.modal = md.dataset.modal; state.edit = false; return render(); }
      const sl = t.closest('[data-sel]'); if (sl && !sl.disabled) { state.sel = sl.dataset.sel; state.modal = null; state.day = 'avg'; render(); const v = $('#view'); v && (v.scrollTop = 0); return; }
      const ls = t.closest('[data-list]'); if (ls) { state.list = ls.dataset.list; return render(); }
      const dy = t.closest('[data-day]'); if (dy) { const d = dy.dataset.day; state.day = d === 'avg' || state.day === +d ? 'avg' : +d; const v = $('#view'), top = v && v.scrollTop; render(); const v2 = $('#view'); v2 && (v2.scrollTop = top); return; }
      const sb = t.closest('[data-stab]'); if (sb) { state.stab = sb.dataset.stab; const v = $('#view'), top = v && v.scrollTop; render(); const v2 = $('#view'); v2 && (v2.scrollTop = top); return; }
      const mt = t.closest('[data-mtab]'); if (mt) { state.mtab = mt.dataset.mtab; return render(); }
      const dsb = t.closest('[data-ds]'); if (dsb) { const i = +dsb.dataset.ds; if (i !== state.active) { state.active = i; state.q = ''; state.day = 'avg'; state.sel = (sorted()[0] || {}).id; } render(); return; }
      const vt = t.closest('[data-vtab]'); if (vt) { state.vtab = vt.dataset.vtab; render(); return; }
      const ck = t.closest('[data-check]'); if (ck) { state.modal = 'check'; state.edit = false; render(); const el = document.getElementById('chk-' + ck.dataset.check); if (el) { el.scrollIntoView({ block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); } return; }
    });
    document.addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'ds-in') return commitRename(t);
      if (t.id === 'in-files' || t.id === 'in-folder') { onFiles(t.files).then(() => { t.value = ''; }); return; }
      if (state.modal === 'criteria' && state.edit) updateImpact();
    });
    document.addEventListener('input', e => {
      if (e.target.id === 'q') { state.q = e.target.value; const pos = e.target.selectionStart; render(); const q = $('#q'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } return; }
      if (state.modal === 'criteria' && state.edit) updateImpact();
    });
    let seeking = false, orb = null;
    document.addEventListener('pointerdown', e => { if (e.target.id !== 'g-cv') return; const rc = e.target.getBoundingClientRect(); if (e.clientX - rc.left < anim.wS) return; orb = { x: e.clientX, y: e.clientY, az: anim.az, el: anim.el }; e.target.setPointerCapture && e.target.setPointerCapture(e.pointerId); e.preventDefault(); });
    document.addEventListener('pointermove', e => { if (!orb) return; anim.az = orb.az - (e.clientX - orb.x) * 0.012; anim.el = Math.min(1.5, Math.max(-0.05, orb.el + (e.clientY - orb.y) * 0.008)); drawGait(); });
    document.addEventListener('pointerup', () => { orb = null; }); document.addEventListener('pointercancel', () => { orb = null; });
    document.addEventListener('dblclick', e => { if (e.target.id === 'g-cv') { anim.az = 0; anim.el = 0.07; drawGait(); } });
    document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('#g-tlw')) { seeking = true; gaitSeek(e.clientX); } });
    document.addEventListener('pointermove', e => { if (seeking) gaitSeek(e.clientX); });
    document.addEventListener('pointerup', () => { seeking = false; });
    const commitRename = t => { if (state.rename == null) return; const v = t.value.trim(), i = +t.dataset.i; if (v && state.sets[i]) state.sets[i].title = v; state.rename = null; render(); };
    document.addEventListener('focusout', e => { if (e.target.id === 'ds-in') commitRename(e.target); });
    document.addEventListener('keydown', e => {
      if (e.target.id === 'ds-in') { if (e.key === 'Enter') commitRename(e.target); else if (e.key === 'Escape') { state.rename = null; render(); } return; }
      if (e.key === 'Escape' && state.modal) { state.modal = null; state.edit = false; return render(); }
      if (!state.user || !out() || state.modal || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const ids = [...document.querySelectorAll('.sitem')].map(b => b.dataset.sel), i = ids.indexOf(state.sel);
        const n = ids[Math.max(0, Math.min(ids.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n && n !== state.sel) { e.preventDefault(); state.sel = n; state.day = 'avg'; render(); }
      }
    });
    ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (state.user) document.body.classList.add('dragging'); }));
    document.addEventListener('dragleave', e => { e.preventDefault(); if (!e.relatedTarget) document.body.classList.remove('dragging'); });
    document.addEventListener('drop', async e => {
      e.preventDefault(); document.body.classList.remove('dragging'); if (!state.user) return;
      const items = e.dataTransfer.items;
      const raw = items && items.length && items[0].webkitGetAsEntry ? await entriesToFiles([...items]) : [...e.dataTransfer.files];
      await onFiles(raw);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bind(); render(); requestAnimationFrame(tick);
    const fromHash = () => { const m = location.hash.match(/demo=(\w+)/); if (m && m[1] === 'errors') m[1] = 'sample'; if (m && DEMOS[m[1]]) { if (!state.user) { state.user = { name: '둘러보기', org: '' }; } demo(m[1]); } };
    fromHash(); window.addEventListener('hashchange', fromHash);
  });
})();
