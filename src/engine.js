/*
 * StrideX-QC 검증 엔진
 * 멀티모달 보행 생체신호 데이터의 의미정확성 검증
 *   데이터 수신부 — 데이터셋별 설정에 따라 원천 데이터·라벨링 데이터를 대상자 정보·보행 측정값으로 읽음
 *   검증부       — ① 대상자 식별자의 센서 유형 간 일치 여부
 *                  ② 보행 지표의 물리적 적합 여부
 *                  ③ 임상 정보와 질환 분류 라벨 간의 정합 및 임상적 정확성 여부
 *   결과 제공부  — 대상자별·검증 항목별 적합/부적합, 부적합 원인 유형, CSV
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SX = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VERSION = '5.8.2';

  /* ---------- 검증 항목 이름 (특허 명세서) ---------- */
  const ITEMS = {
    v1: { no: '①', name: '멀티모달 생체신호 ID 일치성', claim: '대상자 식별자의 센서 유형 간 일치 여부', cause: '식별자 불일치' },
    v2: { no: '②', name: '보행 지표의 물리적 적합성', claim: '보행 지표의 물리적 적합 여부', cause: '물리적 범위 이탈' },
    v3: { no: '③', name: '임상 정보 기반 라벨링 정합성 및 임상적 정확성', claim: '임상 정보와 질환 분류 라벨 간의 정합 및 임상적 정확성 여부', cause: '라벨 정합 오류' },
  };
  const PASS = '적합', FAIL = '부적합', NA = '판정 불가';

  /* ---------- 보행 측정값 사전 (명세서·기능 설계서 용어) ---------- */
  const VARS = {
    stride_length:      { term: '보폭 정보', canon: 'm', kind: 'length' },
    gait_speed:         { term: '보행 속도 정보', canon: 'm/s', kind: 'speed' },
    gait_cycle:         { term: '보행 주기', canon: 's', kind: 'time' },
    balance:            { term: '체중 분배 비율', canon: '%', kind: 'pct' },
    foot_pressure_fore: { term: '발바닥 압력 분포 · 전족부', canon: '%', kind: 'pct' },
    foot_pressure_mid:  { term: '발바닥 압력 분포 · 중족부', canon: '%', kind: 'pct' },
    foot_pressure_rear: { term: '발바닥 압력 분포 · 후족부', canon: '%', kind: 'pct' },
    gait_distance:      { term: '보행 거리', canon: 'm', kind: 'length' },
    step_length:        { term: '보폭 (step)', canon: 'm', kind: 'length' },
    stance_phase_rate:  { term: '지지기 비율', canon: '%', kind: 'pct' },
    swing_phase_rate:   { term: '유각기 비율', canon: '%', kind: 'pct' },
    double_support_time:{ term: '양발 동시 지지 시간', canon: '%', kind: 'pct' },
    knee_flexion_max:   { term: '무릎 최대 굴곡각', canon: '°', kind: 'angle' },
    knee_extension_max: { term: '무릎 최대 신전각', canon: '°', kind: 'angle' },
    foot_clearance:     { term: '발 지면 간격', canon: 'mm', kind: 'mm' },
  };
  const UNIT = {
    length: { m: 1, cm: 0.01, mm: 0.001 },
    speed: { 'm/s': 1, 'cm/s': 0.01, 'km/h': 1 / 3.6 },
    time: { s: 1, ms: 0.001 },
    pct: { '%': 1 }, angle: { '°': 1, deg: 1 }, mm: { mm: 1, cm: 10 },
  };
  function toCanon(v, unit, key) {
    const kind = VARS[key] ? VARS[key].kind : null;
    const f = kind && UNIT[kind] ? UNIT[kind][unit] : 1;
    return v == null ? null : v * (f == null ? 1 : f);
  }

  /* ---------- 데이터셋별 설정 (데이터 수신부) ---------- */
  const DATASETS = {
    'nia2025-json': {
      id: 'nia2025-json',
      name: 'NIA 2025 근골격계 질환 생체신호 데이터 (JSON)',
      format: 'json-per-sensor',
      subjectId: 'meta.patient.id',
      fileNumberPattern: '_(\\d+)\\.json$',
      sensors: [
        { type: '스마트 인솔', key: 'data.smart_insole', values: 'data.smart_insole.values', periods: true,
          vars: {
            stride_length: { path: 'stride_length', unit: 'cm', sides: true },
            gait_speed: { path: 'gait_speed', unit: 'km/h' },
            balance: { path: 'balance', unit: '%', sides: true },
            foot_pressure_fore: { path: 'foot_pressure_fore', unit: '%', sides: true },
            foot_pressure_mid: { path: 'foot_pressure_mid', unit: '%', sides: true },
            foot_pressure_rear: { path: 'foot_pressure_rear', unit: '%', sides: true },
            gait_distance: { path: 'gait_distance', unit: 'cm' },
          } },
        { type: '보행매트', key: 'data.gait_pad', values: 'data.gait_pad.values', periods: false,
          vars: {
            step_length: { path: 'step_length', unit: 'cm', sides: true },
            gait_speed: { path: 'velocity', unit: 'cm/s' },
            stance_phase_rate: { path: 'stance_phase_rate', unit: '%', sides: true },
            swing_phase_rate: { path: 'swing_phase_rate', unit: '%', sides: true },
            double_support_time: { path: 'double_support_time', unit: '%', sides: true },
          } },
        { type: 'IMU 센서', key: 'data.imu_sensor', values: 'data.imu_sensor.values', periods: false,
          vars: {
            gait_cycle: { path: 'gait_cycle', unit: 's', sides: true },
            knee_flexion_max: { path: 'knee_flexion_max', unit: '°', sides: true },
            knee_extension_max: { path: 'knee_extension_max', unit: '°', sides: true },
            foot_clearance: { path: 'foot_clearance', unit: 'mm', sides: true },
          } },
      ],
      clinical: {
        label: 'labels.annotation.class', side: 'labels.annotation.side', region: 'labels.annotation.region',
        diagnosisText: 'labels.diagnosis_text', symptom: 'meta.patient.symptom', condition: 'meta.patient.condition',
        body: { gender: 'meta.patient.gender', age: 'meta.patient.age', height: 'meta.patient.height', weight: 'meta.patient.weight',
          bmi: 'meta.patient.bmi', foot_size: 'meta.patient.foot_size', leg_length_L: 'meta.patient.leg_length_L', leg_length_R: 'meta.patient.leg_length_R' },
      },
      labelMap: { '0': '정상', '1': '무릎관절염' },
    },
    'demo-csv': {
      id: 'demo-csv',
      name: '다른 구조 예시 — 센서 유형별 CSV (가상 구조)',
      format: 'csv-tables',
      tables: [
        { role: 'clinical', file: 'subjects.csv', id: 'subject_id',
          label: 'dx', symptom: 'symptom', diagnosisText: 'diagnosis', region: 'region', side: 'side', condition: 'condition',
          body: { gender: 'sex', age: 'age', height: 'height_cm', weight: 'weight_kg', bmi: 'bmi' } },
        { role: 'sensor', type: '스마트 인솔', file: 'insole_daily.csv', id: 'subject_id', period: 'day',
          vars: {
            stride_length: { cols: ['stride_l_m', 'stride_r_m'], unit: 'm' },
            gait_speed: { col: 'speed_mps', unit: 'm/s' },
            balance: { cols: ['balance_l', 'balance_r'], unit: '%' },
          } },
        { role: 'sensor', type: '보행매트', file: 'gaitmat.csv', id: 'subject_id',
          vars: {
            step_length: { cols: ['step_l_m', 'step_r_m'], unit: 'm' },
            gait_speed: { col: 'velocity_mps', unit: 'm/s' },
            stance_phase_rate: { cols: ['stance_l', 'stance_r'], unit: '%' },
            double_support_time: { cols: ['double_support_l', 'double_support_r'], unit: '%' },
          } },
        { role: 'sensor', type: 'IMU 센서', file: 'imu.csv', id: 'subject_id',
          vars: {
            gait_cycle: { cols: ['gait_cycle_l_s', 'gait_cycle_r_s'], unit: 's' },
            knee_flexion_max: { cols: ['knee_flex_l', 'knee_flex_r'], unit: '°' },
            knee_extension_max: { cols: ['knee_ext_l', 'knee_ext_r'], unit: '°' },
            foot_clearance: { cols: ['clearance_l_mm', 'clearance_r_mm'], unit: 'mm' },
          } },
      ],
      labelMap: { control: '정상', knee_OA: '무릎관절염' },
    },
  };

  /* ---------- 미리 설정된 기준 (검증부) ---------- */
  const CRITERIA = {
    'nia2025-knee-oa': {
      id: 'nia2025-knee-oa',
      name: 'NIA 2025 무릎관절염',
      requiredSensors: ['스마트 인솔', '보행매트', 'IMU 센서'],
      gaitIndexSensors: ['스마트 인솔'],
      groups: {
        '정상': { gaitCycleRange: [0.908, 1.334], symptom: 'absent', dxMustContain: [], dxMustNotContain: ['관절염'], region: 'absent' },
        '무릎관절염': { gaitCycleRange: [0.840, 1.638], symptom: 'present', dxMustContain: ['관절염'], dxMustNotContain: ['특이사항 없음'], region: ['무릎'] },
      },
      absentWords: ['없음', '-', 'none', 'null', '해당 없음', 'n/a'],
      timeseriesMaxChange: 1.0,
      crossSensorTolerancePct: null,
      referenceSource: 'Sun, Jun, et al. Clinical gait evaluation of patients with knee osteoarthritis. Gait & Posture 58 (2017): 319–324 — Mean ± 3SD (검사 기준서 및 기능 설계서)',
      auxExpect: [
        { key: 'stride_length', sensor: '스마트 인솔', dir: -1 },
        { key: 'gait_speed', sensor: '스마트 인솔', dir: -1 },
        { key: 'step_length', sensor: '보행매트', dir: -1 },
        { key: 'gait_speed', sensor: '보행매트', dir: -1 },
        { key: 'double_support_time', sensor: '보행매트', dir: 1 },
        { key: 'foot_clearance', sensor: 'IMU 센서', dir: -1 },
      ],
    },
  };

  /* ---------- 공통 도구 ---------- */
  function get(o, path) {
    if (!path) return undefined;
    return path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
  }
  function num(v) {
    if (v == null || v === '') return null;
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/,/g, ''));
    return isFinite(n) ? n : null;
  }
  const mean = a => { const b = a.filter(x => x != null && isFinite(x)); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; };
  const clone = o => JSON.parse(JSON.stringify(o));

  // UTF-8 한글이 Windows-1252로 잘못 읽혀 저장된 글자(예: "ì—†ìŒ")를 되살림
  const CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };
  function repairText(s) {
    if (typeof s !== 'string' || /[가-힣]/.test(s) || !/[À-ÿ]/.test(s)) return { text: s, repaired: false };
    const bytes = [];
    for (const ch of s) {
      const o = ch.codePointAt(0);
      if (o < 0x100) bytes.push(o); else if (CP1252[o] !== undefined) bytes.push(CP1252[o]); else return { text: s, repaired: false };
    }
    try {
      const t = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
      if (/[가-힣]/.test(t)) return { text: t, repaired: true };
    } catch (e) { /* 그대로 둠 */ }
    return { text: s, repaired: false };
  }

  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(c => c.trim() !== ''));
    if (!nonEmpty.length) return { header: [], records: [] };
    const header = nonEmpty[0].map(h => h.trim());
    return { header, records: nonEmpty.slice(1).map(r => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()]))) };
  }
  const baseName = n => String(n).split(/[\\/]/).pop();

  /* ---------- 데이터셋 설정 자동 선택 ---------- */
  function detectDataset(files) {
    const names = files.map(f => baseName(f.name).toLowerCase());
    for (const ds of Object.values(DATASETS)) {
      if (ds.format === 'csv-tables') {
        if (ds.tables.every(t => names.includes(t.file.toLowerCase()))) return ds.id;
      }
    }
    for (const f of files) {
      if (!/\.json$/i.test(f.name)) continue;
      let j; try { j = JSON.parse(f.text); } catch (e) { continue; }
      for (const ds of Object.values(DATASETS)) {
        if (ds.format === 'json-per-sensor' && ds.sensors.some(s => get(j, s.key) !== undefined)) return ds.id;
      }
    }
    return null;
  }

  /* ---------- 데이터 수신부: 파일 → 대상자 정보·보행 측정값 ---------- */
  function readVar(container, spec, key) {
    const raw = get(container, spec.path);
    if (raw == null) return null;
    if (spec.sides) {
      const L = num(raw && raw.L), R = num(raw && raw.R);
      return { L: toCanon(L, spec.unit, key), R: toCanon(R, spec.unit, key), raw: { L: raw && raw.L, R: raw && raw.R }, unit: spec.unit };
    }
    return { value: toCanon(num(raw), spec.unit, key), raw, unit: spec.unit };
  }
  function readClinical(obj, spec, from) {
    const out = { from, repaired: [] };
    const fix = (k, v) => { const r = repairText(v); if (r.repaired) out.repaired.push(k); return r.text; };
    for (const k of ['label', 'side', 'region', 'diagnosisText', 'symptom', 'condition']) {
      const v = spec[k] ? (typeof obj.__row === 'object' ? obj.__row[spec[k]] : get(obj, spec[k])) : undefined;
      out[k] = v == null ? null : fix(k, typeof v === 'string' ? v : String(v));
      if (out[k] === '') out[k] = null;
    }
    out.body = {};
    for (const [k, p] of Object.entries(spec.body || {})) {
      const v = typeof obj.__row === 'object' ? obj.__row[p] : get(obj, p);
      out.body[k] = v == null ? null : fix('body.' + k, String(v));
    }
    return out;
  }

  function receive(files, datasetId) {
    const ds = DATASETS[datasetId];
    const subjects = new Map();
    const log = [];
    const sub = id => {
      if (!subjects.has(id)) subjects.set(id, { id, sensors: {}, clinical: [], fileNumbers: new Set() });
      return subjects.get(id);
    };
    if (ds.format === 'json-per-sensor') {
      for (const f of files) {
        const name = baseName(f.name);
        if (!/\.json$/i.test(name)) { log.push({ file: name, status: 'skip', msg: 'JSON 파일이 아님' }); continue; }
        let j; try { j = JSON.parse(f.text); } catch (e) { log.push({ file: name, status: 'error', msg: 'JSON을 읽을 수 없음' }); continue; }
        const sensor = ds.sensors.find(s => get(j, s.key) !== undefined);
        if (!sensor) { log.push({ file: name, status: 'error', msg: '센서 유형을 찾을 수 없음' }); continue; }
        const idRaw = get(j, ds.subjectId);
        if (idRaw == null || idRaw === '') { log.push({ file: name, status: 'error', msg: '대상자 식별자 없음', sensor: sensor.type }); continue; }
        const id = String(idRaw).trim();
        const m = ds.fileNumberPattern ? name.match(new RegExp(ds.fileNumberPattern)) : null;
        const fileNo = m ? m[1] : null;
        const s = sub(id);
        if (fileNo) s.fileNumbers.add(fileNo);
        const values = get(j, sensor.values) || {};
        const entry = { type: sensor.type, file: name, fileNo, idRaw: id, periodic: sensor.periods, periods: [], vars: {} };
        if (sensor.periods) {
          const keys = Object.keys(values).sort((a, b) => (num(a.replace(/\D+/g, '')) || 0) - (num(b.replace(/\D+/g, '')) || 0));
          for (const pk of keys) {
            const p = { period: pk, label: pk.replace(/^day_?/i, 'Day '), vars: {} };
            for (const [k, spec] of Object.entries(sensor.vars)) { const v = readVar(values[pk], spec, k); if (v) p.vars[k] = v; }
            entry.periods.push(p);
          }
        } else {
          for (const [k, spec] of Object.entries(sensor.vars)) { const v = readVar(values, spec, k); if (v) entry.vars[k] = v; }
        }
        if (s.sensors[sensor.type]) { s.sensors[sensor.type].duplicates = (s.sensors[sensor.type].duplicates || []).concat(name); }
        else s.sensors[sensor.type] = entry;
        const cl = readClinical(j, ds.clinical, sensor.type + ' 라벨링 데이터 · ' + name);
        s.clinical.push(cl);
        log.push({ file: name, status: 'ok', sensor: sensor.type, id, repaired: cl.repaired, periods: entry.periods.length || null });
      }
    } else if (ds.format === 'csv-tables') {
      const byName = new Map(files.map(f => [baseName(f.name).toLowerCase(), f]));
      for (const t of ds.tables) {
        const f = byName.get(t.file.toLowerCase());
        if (!f) { log.push({ file: t.file, status: 'error', msg: '설정에 적힌 파일이 없음' }); continue; }
        const { records } = parseCSV(f.text);
        if (t.role === 'clinical') {
          for (const r of records) {
            const id = (r[t.id] || '').trim(); if (!id) continue;
            sub(id).clinical.push(readClinical({ __row: r }, t, t.file));
          }
          log.push({ file: t.file, status: 'ok', sensor: '임상 정보', rows: records.length, subjects: new Set(records.map(r => r[t.id])).size });
          continue;
        }
        const grouped = new Map();
        for (const r of records) { const id = (r[t.id] || '').trim(); if (!id) continue; if (!grouped.has(id)) grouped.set(id, []); grouped.get(id).push(r); }
        for (const [id, rows] of grouped) {
          const entry = { type: t.type, file: t.file, fileNo: null, idRaw: id, periodic: !!t.period, periods: [], vars: {} };
          const readRow = r => {
            const out = {};
            for (const [k, spec] of Object.entries(t.vars)) {
              if (spec.cols) out[k] = { L: toCanon(num(r[spec.cols[0]]), spec.unit, k), R: toCanon(num(r[spec.cols[1]]), spec.unit, k), raw: { L: r[spec.cols[0]], R: r[spec.cols[1]] }, unit: spec.unit };
              else out[k] = { value: toCanon(num(r[spec.col]), spec.unit, k), raw: r[spec.col], unit: spec.unit };
            }
            return out;
          };
          if (t.period) {
            rows.sort((a, b) => (num(a[t.period]) || 0) - (num(b[t.period]) || 0));
            for (const r of rows) entry.periods.push({ period: 'day_' + r[t.period], label: 'Day ' + r[t.period], vars: readRow(r) });
          } else entry.vars = readRow(rows[0]);
          sub(id).sensors[t.type] = entry;
        }
        log.push({ file: t.file, status: 'ok', sensor: t.type, rows: records.length, subjects: grouped.size });
      }
    }
    return { dataset: ds, subjects: [...subjects.values()], log };
  }

  /* ---------- 검증부 ---------- */
  const isAbsent = (v, words) => v == null || String(v).trim() === '' || words.includes(String(v).trim().toLowerCase());

  function verifyV1(s, ctx) {
    const required = ctx.criteria.requiredSensors || ctx.dataset.sensors?.map(x => x.type) || [];
    const present = Object.keys(s.sensors);
    const missing = required.filter(t => !present.includes(t));
    const rows = required.map(t => {
      const e = s.sensors[t];
      return { type: t, file: e ? e.file : null, id: e ? e.idRaw : null, ok: !!e, duplicates: e && e.duplicates || null };
    });
    const reasons = [];
    if (missing.length) reasons.push(`대상자 식별자 ${s.id}에 ${missing.join('·')} 데이터가 없음 — 데이터 세트 전체 부적합`);
    // 같은 파일 번호를 가진 다른 식별자 찾기 (예: 스마트 인솔에 SUBJ_455로 잘못 기재)
    const hints = [], clues = [];
    for (const t of missing) {
      for (const other of ctx.subjects) {
        if (other === s || !other.sensors[t]) continue;
        const e = other.sensors[t];
        if (e.fileNo && s.fileNumbers.has(e.fileNo)) { hints.push(`같은 파일 번호(${e.fileNo})의 ${t} 데이터 ${e.file}에는 대상자 식별자가 ${other.id}로 기재됨`); clues.push({ type: t, file: e.file, id: other.id, fileNo: e.fileNo }); }
      }
    }
    for (const t of present) {
      const e = s.sensors[t];
      if (e.fileNo && !String(s.id).replace(/\D+/g, '').endsWith(e.fileNo)) {
        hints.push(`${e.file}: 파일 번호 ${e.fileNo}와 대상자 식별자 ${s.id}가 다름`);
      }
    }
    for (const r of rows) if (r.duplicates) reasons.push(`${r.type} 데이터가 둘 이상 (${[r.file].concat(r.duplicates).join(', ')})`);
    const verdict = missing.length || rows.some(r => r.duplicates) ? FAIL : PASS;
    return { verdict, rows, missing, reasons, hints, clues };
  }

  function gaitCycleSeries(s, allowed) {
    const ok = e => !allowed || !allowed.length || allowed.includes(e.type);
    // 1) 측정 기간별 보폭 정보·보행 속도 정보 → 보행 주기 산출 (청구항 4)
    for (const e of Object.values(s.sensors)) {
      if (!ok(e) || !e.periodic || !e.periods.length) continue;
      const hasPair = e.periods.some(p => p.vars.stride_length && p.vars.gait_speed);
      if (!hasPair) continue;
      const series = e.periods.map(p => {
        const st = p.vars.stride_length, sp = p.vars.gait_speed && p.vars.gait_speed.value;
        let L = null, R = null, M = null;
        if (st && sp) {
          if (st.L != null) L = st.L / sp;
          if (st.R != null) R = st.R / sp;
          if (st.value != null) M = st.value / sp;
          if (M == null) M = mean([L, R]);
        }
        return { period: p.period, label: p.label, L, R, value: M, stride: st, speed: sp };
      });
      return { source: e.type, file: e.file, method: 'computed', series };
    }
    // 2) 센서가 보행 주기를 직접 준 경우
    for (const e of Object.values(s.sensors)) {
      if (ok(e) && e.periodic && e.periods.some(p => p.vars.gait_cycle)) {
        return { source: e.type, file: e.file, method: 'given', series: e.periods.map(p => { const g = p.vars.gait_cycle || {}; return { period: p.period, label: p.label, L: g.L ?? null, R: g.R ?? null, value: g.value ?? mean([g.L, g.R]) }; }) };
      }
    }
    for (const e of Object.values(s.sensors)) {
      if (ok(e) && !e.periodic && e.vars.gait_cycle) { const g = e.vars.gait_cycle; return { source: e.type, file: e.file, method: 'given', series: [{ period: 'single', label: '측정값', L: g.L ?? null, R: g.R ?? null, value: g.value ?? mean([g.L, g.R]) }] }; }
    }
    return null;
  }

  function verifyV2(s, group, ctx) {
    const c = ctx.criteria;
    const gc = gaitCycleSeries(s, c.gaitIndexSensors);
    const out = { verdict: NA, reasons: [], gc, mean: null, range: null, timeseries: null, cross: [] };
    if (!gc) { out.reasons.push(c.gaitIndexSensors && c.gaitIndexSensors.length ? `${c.gaitIndexSensors.join('·')} 데이터에 보행 지표를 얻을 보행 측정값이 없음` : '보행 지표를 얻을 보행 측정값(보폭 정보·보행 속도 정보 또는 보행 주기)이 없음'); return out; }
    out.mean = mean(gc.series.map(x => x.value));
    const g = group && c.groups[group];
    if (!g) { out.reasons.push('질환 분류군을 알 수 없어 참조 범위를 정할 수 없음'); }
    else {
      out.range = g.gaitCycleRange;
      const [lo, hi] = g.gaitCycleRange;
      out.verdict = out.mean >= lo && out.mean <= hi ? PASS : FAIL;
      out.reasons.push(`측정 기간 ${gc.series.length}개 평균 보행 주기 ${out.mean.toFixed(3)}s — ${group} 참조 범위 ${lo.toFixed(3)}s ~ ${hi.toFixed(3)}s ${out.verdict === PASS ? '안' : '밖'}`);
    }
    // 실시예: 시계열적 일관성
    if (gc.series.length > 1 && c.timeseriesMaxChange != null) {
      const v = gc.series.map(x => x.value), thr = c.timeseriesMaxChange, flags = [];
      for (let i = 0; i < v.length; i++) {
        const dPrev = i > 0 ? Math.abs(v[i] - v[i - 1]) : null, dNext = i < v.length - 1 ? Math.abs(v[i + 1] - v[i]) : null;
        const over = [dPrev, dNext].filter(d => d != null);
        if (over.length && over.every(d => d > thr)) flags.push({ index: i, label: gc.series[i].label, value: v[i], change: Math.max(...over) });
      }
      out.timeseries = { threshold: thr, flags, verdict: flags.length ? FAIL : PASS };
    }
    // 실시예: 센서 유형 간 보행 측정값 일치 (참고)
    const speedBy = {};
    for (const e of Object.values(s.sensors)) {
      const vals = e.periodic ? e.periods.map(p => p.vars.gait_speed && p.vars.gait_speed.value) : [e.vars.gait_speed && e.vars.gait_speed.value];
      const m = mean(vals); if (m != null) speedBy[e.type] = m;
    }
    const st = Object.entries(speedBy);
    for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
      out.cross.push(crossRow('보행 속도 정보', st[i], st[j], 'm/s', c.crossSensorTolerancePct));
    }
    const imu = Object.values(s.sensors).find(e => !e.periodic && e.vars.gait_cycle);
    if (gc.method === 'computed' && imu) {
      const g2 = imu.vars.gait_cycle; const m2 = g2.value ?? mean([g2.L, g2.R]);
      out.cross.push(crossRow('보행 주기', [gc.source + ' (산출)', out.mean], [imu.type, m2], 's', c.crossSensorTolerancePct));
    }
    return out;
  }
  function crossRow(term, a, b, unit, tol) {
    const diffPct = Math.abs(a[1] - b[1]) / ((a[1] + b[1]) / 2) * 100;
    return { term, a: { sensor: a[0], value: a[1] }, b: { sensor: b[0], value: b[1] }, unit, diffPct,
      verdict: tol == null ? null : (diffPct <= tol ? PASS : FAIL), tolerance: tol };
  }

  function verifyV3(s, ctx) {
    const c = ctx.criteria, words = c.absentWords.map(w => w.toLowerCase());
    const out = { verdict: NA, checks: [], reasons: [], clinical: null, group: null, aux: [], notes: [] };
    if (!s.clinical.length) { out.reasons.push('임상 정보(라벨링 데이터)가 없음'); return out; }
    const primary = s.clinical.find(x => !x.repaired.length) || s.clinical[0];
    out.clinical = primary;
    for (const x of s.clinical) if (x.repaired.length) out.notes.push(`${x.from}: 한글이 깨진 값(${x.repaired.join(', ')})을 복원해 읽음`);
    const labelSet = [...new Set(s.clinical.map(x => x.label))];
    const label = primary.label;
    const group = ctx.dataset.labelMap[label] || null;
    out.group = group;
    if (labelSet.length > 1) out.checks.push({ name: '질환 분류 라벨 (센서 유형 간)', actual: labelSet.join(' / '), expect: '모든 라벨링 데이터에서 같음', ok: false });
    if (!group) { out.reasons.push(`질환 분류 라벨 "${label}"을 질환 분류군에 연결할 수 없음`); out.verdict = labelSet.length > 1 ? FAIL : NA; return out; }
    const g = c.groups[group];
    // 증상 정보
    const symAbsent = isAbsent(primary.symptom, words);
    out.checks.push({ name: '증상 정보', actual: primary.symptom ?? '없음', expect: g.symptom === 'present' ? '증상이 기재됨' : '증상 없음',
      ok: g.symptom === 'present' ? !symAbsent : symAbsent, primary: true });
    // 진단 텍스트
    const dx = primary.diagnosisText;
    if (isAbsent(dx, words)) out.checks.push({ name: '진단 텍스트', actual: '없음', expect: '진단 텍스트가 기재됨', ok: null, primary: true });
    else {
      const missingKw = (g.dxMustContain || []).filter(k => !dx.includes(k));
      const badKw = (g.dxMustNotContain || []).filter(k => dx.includes(k));
      const expect = [g.dxMustContain && g.dxMustContain.length ? `「${g.dxMustContain.join('·')}」 포함` : '', g.dxMustNotContain && g.dxMustNotContain.length ? `「${g.dxMustNotContain.join('·')}」 없음` : ''].filter(Boolean).join(', ');
      out.checks.push({ name: '진단 텍스트', actual: dx, expect, ok: !missingKw.length && !badKw.length, primary: true, missingKw, badKw });
    }
    // 질환 부위
    const reg = primary.region;
    if (g.region === 'absent') out.checks.push({ name: '질환 부위', actual: reg ?? '없음', expect: '질환 부위 없음', ok: isAbsent(reg, words) });
    else if (Array.isArray(g.region)) out.checks.push({ name: '질환 부위', actual: reg ?? '없음', expect: g.region.join('·'), ok: !isAbsent(reg, words) && g.region.some(r => String(reg).includes(r)) });
    const decided = out.checks.filter(x => x.ok !== null);
    const primaryDecided = out.checks.filter(x => x.primary && x.ok !== null);
    if (!primaryDecided.length) { out.verdict = NA; out.reasons.push('증상 정보·진단 텍스트 없음'); }
    else out.verdict = decided.every(x => x.ok) ? PASS : FAIL;
    for (const x of out.checks) if (x.ok === false) out.reasons.push(`${x.name}: 「${x.actual}」 — ${group}이면 ${x.expect}`);
    if (out.verdict === PASS) out.reasons.push(`증상 정보·진단 텍스트가 질환 분류 라벨(${label} · ${group})과 정합`);
    return out;
  }

  function auxIndicators(s, group, ctx, all) {
    const c = ctx.criteria; if (!c.auxExpect) return [];
    const valueOf = (subj, key, sensor) => {
      const e = subj.sensors[sensor]; if (!e) return null;
      const pick = v => v ? (v.value ?? mean([v.L, v.R])) : null;
      return e.periodic ? mean(e.periods.map(p => pick(p.vars[key]))) : pick(e.vars[key]);
    };
    const normals = all.filter(x => x !== s && x._group === '정상');
    return c.auxExpect.map(a => {
      const v = valueOf(s, a.key, a.sensor);
      const ref = mean(normals.map(n => valueOf(n, a.key, a.sensor)));
      const dir = v == null || ref == null ? null : Math.sign(v - ref);
      return { key: a.key, term: VARS[a.key].term, sensor: a.sensor, unit: VARS[a.key].canon, value: v, ref, refN: normals.length, dir, expectDir: a.dir, oaLike: dir == null ? null : dir === a.dir };
    });
  }


  /* ---------- 판정 근거 (짧게, 값 중심) ---------- */
  function msgV1(s, v1) {
    if (v1.verdict === PASS) return `${v1.rows.length}개 센서 유형 일치`;
    const parts = [];
    if (v1.missing.length) parts.push(`${v1.missing.join('·')} 없음`);
    const dup = v1.rows.filter(r => r.duplicates); if (dup.length) parts.push(`${dup.map(r => r.type).join('·')} 파일 둘 이상`);
    const h = v1.hints.find(x => x.startsWith('같은 파일 번호'));
    if (h) { const m = h.match(/같은 파일 번호\((\d+)\)의 (.+?) 데이터 .+?에는 대상자 식별자가 (.+?)로 기재됨/); if (m) parts.push(`${m[2]} ${m[1]}번 파일은 ${m[3]}`); }
    return parts.join(' · ');
  }
  function msgV2(v2, group, ctx) {
    if (v2.verdict === NA) {
      if (!v2.gc) { const gs = ctx && ctx.criteria.gaitIndexSensors; return `${gs && gs.length ? gs.join('·') + ' ' : ''}보폭 정보·보행 속도 정보 없음`; }
      return '질환 분류군 없음';
    }
    const [lo, hi] = v2.range.map(x => (+x).toFixed(3)), m = v2.mean.toFixed(3);
    let t = v2.verdict === PASS ? `평균 ${m} s · 참조 범위 안` : `평균 ${m} s · ${v2.mean > +hi ? `상한 ${hi} s 초과` : `하한 ${lo} s 미만`}`;
    if (v2.timeseries && v2.timeseries.flags.length) t += ` · ${v2.timeseries.flags.map(f => `${f.label} 급변 ${f.value.toFixed(2)} s`).join(', ')}`;
    return t;
  }
  function msgV3(v3) {
    if (v3.verdict === NA) return v3.clinical ? (v3.group ? '증상 정보·진단 텍스트 없음' : `질환 분류 라벨 ${v3.clinical.label} — 질환 분류군 없음`) : '임상 정보 없음';
    const g = v3.group;
    if (v3.verdict === PASS) return `${g} 라벨과 일치`;
    return `${g} 라벨 · ` + v3.checks.filter(x => x.ok === false).map(x => {
      if (x.name === '증상 정보') return x.expect === '증상 없음' ? `증상 정보 있음(${x.actual})` : '증상 정보 없음';
      if (x.name === '진단 텍스트') return [...(x.badKw || []).map(k => `진단 텍스트에 「${k}」`), ...(x.missingKw || []).map(k => `진단 텍스트에 「${k}」 없음`)].join(' · ') || '진단 텍스트 불일치';
      if (x.name === '질환 부위') return x.expect === '질환 부위 없음' ? `질환 부위 있음(${x.actual})` : `질환 부위 ${x.actual}`;
      if (x.name.startsWith('질환 분류 라벨')) return `센서 유형 간 라벨 다름(${x.actual})`;
      return `${x.name} ${x.actual}`;
    }).join(' · ');
  }

  function verify(received, criteriaId, criteriaOverride) {
    const criteria = criteriaOverride || CRITERIA[criteriaId];
    const ctx = { dataset: received.dataset, criteria, subjects: received.subjects };
    // 질환 분류군 먼저 정함 (보조 지표 비교용)
    for (const s of received.subjects) {
      const primary = s.clinical.find(x => !x.repaired.length) || s.clinical[0];
      s._group = primary ? (received.dataset.labelMap[primary.label] || null) : null;
    }
    const results = received.subjects.map(s => {
      const v1 = verifyV1(s, ctx);
      const v3 = verifyV3(s, ctx);
      const v2 = verifyV2(s, v3.group || s._group, ctx);
      v3.aux = auxIndicators(s, v3.group, ctx, received.subjects);
      v1.message = msgV1(s, v1); v2.message = msgV2(v2, v3.group || s._group, ctx); v3.message = msgV3(v3);
      const causes = [];
      if (v1.verdict === FAIL) causes.push(ITEMS.v1.cause);
      if (v2.verdict === FAIL) causes.push(ITEMS.v2.cause);
      if (v3.verdict === FAIL) causes.push(ITEMS.v3.cause);
      const anyNA = [v1, v2, v3].some(v => v.verdict === NA);
      const status = causes.length ? '재검토 대상' : anyNA ? '재검토 대상' : '활용 가능 대상';
      return { id: s.id, subject: s, group: v3.group || s._group, label: v3.clinical ? v3.clinical.label : null, v1, v2, v3, causes, status };
    });
    results.sort((a, b) => String(a.id).localeCompare(String(b.id), 'ko', { numeric: true }));
    const count = k => ({ [PASS]: results.filter(r => r[k].verdict === PASS).length, [FAIL]: results.filter(r => r[k].verdict === FAIL).length, [NA]: results.filter(r => r[k].verdict === NA).length });
    const summary = {
      subjects: results.length,
      usable: results.filter(r => r.status === '활용 가능 대상').length,
      review: results.filter(r => r.status === '재검토 대상').length,
      v1: count('v1'), v2: count('v2'), v3: count('v3'),
      causes: Object.fromEntries(Object.values(ITEMS).map(i => [i.cause, results.filter(r => r.causes.includes(i.cause)).length])),
    };
    return { version: VERSION, dataset: received.dataset, criteria, results, summary, log: received.log };
  }

  function run(files, opts = {}) {
    const datasetId = opts.datasetId || detectDataset(files);
    if (!datasetId) throw new Error('데이터셋 구조를 알아볼 수 없습니다. 데이터셋별 설정을 확인하세요.');
    const received = receive(files, datasetId);
    return verify(received, opts.criteriaId || 'nia2025-knee-oa', opts.criteria);
  }

  /* ---------- 결과 제공부: CSV ---------- */
  function toCSV(out, meta = {}) {
    const f3 = v => v == null ? '' : (+v).toFixed(3);
    const head = ['대상자 식별자', '질환 분류 라벨', '질환 분류군', '센서 유형',
      `${ITEMS.v1.no} ${ITEMS.v1.name}`, `${ITEMS.v1.no} 근거`,
      `${ITEMS.v2.no} ${ITEMS.v2.name}`, '평균 보행 주기(s)', '참조 범위(s)', `${ITEMS.v2.no} 근거`,
      `${ITEMS.v3.no} ${ITEMS.v3.name}`, `${ITEMS.v3.no} 근거`,
      '부적합 원인 유형', '구분', '시계열적 일관성(실시예)', '센서 유형 간 보행 측정값(참고)', '데이터셋별 설정', '미리 설정된 기준', '도구 버전', '검수자', '판정 시각'];
    const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const lines = [head.map(esc).join(',')];
    for (const r of out.results) {
      lines.push([
        r.id, r.label ?? '', r.group ?? '', Object.keys(r.subject.sensors).join('·'),
        r.v1.verdict, r.v1.message,
        r.v2.verdict, f3(r.v2.mean), r.v2.range ? `${f3(r.v2.range[0])}–${f3(r.v2.range[1])}` : '', r.v2.message,
        r.v3.verdict, r.v3.message,
        r.causes.join('·'), r.status,
        r.v2.timeseries ? (r.v2.timeseries.flags.length ? '부적합: ' + r.v2.timeseries.flags.map(f => `${f.label} ${f.value.toFixed(2)}s`).join(', ') : '적합') : '',
        r.v2.cross.map(x => `${x.term} ${x.a.sensor} ${x.a.value.toFixed(3)} vs ${x.b.sensor} ${x.b.value.toFixed(3)} ${x.unit} (차이 ${x.diffPct.toFixed(1)}%)`).join(' / '),
        out.dataset.name, out.criteria.name, 'StrideX-QC ' + out.version, meta.inspector || '', meta.time || '',
      ].map(esc).join(','));
    }
    return '﻿' + lines.join('\r\n');
  }

  /* ---------- 시험용 데이터 만들기 ---------- */
  // 오류 넣기: 검사 기준서 및 기능 설계서·명세서의 부적합 사례를 NIA 데이터에 넣음
  function injectErrors(files) {
    const out = files.map(f => ({ name: f.name, text: f.text }));
    const edit = (name, fn) => { const f = out.find(x => baseName(x.name) === name); if (!f) return; const j = JSON.parse(f.text); fn(j); f.text = JSON.stringify(j, null, 2); };
    // ① 스마트 인솔 대상자 식별자 오기 SUBJ_045 → SUBJ_455 (기능 설계서 사례)
    edit('lb_02_insole_045.json', j => { j.meta.patient.id = 'SUBJ_455'; });
    // ② Day 10 보행 주기가 5.46s가 되도록 (명세서 사례)
    edit('lb_02_insole_046.json', j => { const d = j.data.smart_insole.values.day_10; const st = (num(d.stride_length.L) + num(d.stride_length.R)) / 2 / 100; d.gait_speed = (st / 5.46 * 3.6).toFixed(4); });
    // ② 10일 전체 보행 속도가 낮게 기록되어 평균 보행 주기가 참조 범위를 벗어나도록
    edit('lb_01_insole_038.json', j => { for (const d of Object.values(j.data.smart_insole.values)) d.gait_speed = (num(d.gait_speed) * 0.78).toFixed(2); });
    // ③ 증상 정보·진단 텍스트가 관절염인데 정상으로 라벨링 (기능 설계서 사례)
    for (const n of ['lb_02_insole_047.json', 'lb_02_imu_047.json', 'lb_02_pad_047.json']) edit(n, j => { j.labels.annotation.class = '0'; });
    // ③ 증상 정보가 존재함에도 정상으로 라벨링 (기능 설계서 사례)
    for (const n of ['lb_01_insole_039.json', 'lb_01_imu_039.json', 'lb_01_pad_039.json']) edit(n, j => { j.meta.patient.symptom = '보행시 통증'; });
    return out;
  }
  const INJECTED_EXPECT = {
    SUBJ_038: { v1: PASS, v2: FAIL, v3: PASS },
    SUBJ_039: { v1: PASS, v2: PASS, v3: FAIL },
    SUBJ_040: { v1: PASS, v2: PASS, v3: PASS },
    SUBJ_045: { v1: FAIL, v2: NA, v3: PASS },
    SUBJ_455: { v1: FAIL, v2: PASS, v3: PASS },
    SUBJ_046: { v1: PASS, v2: FAIL, v3: PASS },
    SUBJ_047: { v1: PASS, v2: PASS, v3: FAIL },
  };

  // 형식 바꾸기: 같은 값을 센서 유형별 CSV(다른 항목 이름·단위·라벨 표기)로 바꿈
  function toCSVStructure(files) {
    const rec = { subjects: [], insole: [], mat: [], imu: [] };
    const seen = new Set();
    const n = v => num(v);
    for (const f of files) {
      const j = JSON.parse(f.text); const p = j.meta.patient; const id = p.id;
      if (!seen.has(id)) {
        seen.add(id);
        rec.subjects.push({ subject_id: id, dx: { '0': 'control', '1': 'knee_OA' }[j.labels.annotation.class] || j.labels.annotation.class,
          symptom: p.symptom ?? '', diagnosis: j.labels.diagnosis_text ?? '', region: j.labels.annotation.region ?? '', side: j.labels.annotation.side ?? '',
          condition: p.condition ?? '', sex: p.gender, age: p.age, height_cm: p.height, weight_kg: p.weight, bmi: p.bmi });
      }
      if (j.data.smart_insole) for (const [k, d] of Object.entries(j.data.smart_insole.values)) {
        rec.insole.push({ subject_id: id, day: k.replace(/\D+/g, ''), stride_l_m: (n(d.stride_length.L) / 100).toFixed(3), stride_r_m: (n(d.stride_length.R) / 100).toFixed(3),
          speed_mps: (n(d.gait_speed) / 3.6).toFixed(6), balance_l: d.balance.L, balance_r: d.balance.R });
      }
      if (j.data.gait_pad) { const v = j.data.gait_pad.values; rec.mat.push({ subject_id: id, step_l_m: (n(v.step_length.L) / 100).toFixed(5), step_r_m: (n(v.step_length.R) / 100).toFixed(5), velocity_mps: (n(v.velocity) / 100).toFixed(4), stance_l: v.stance_phase_rate.L, stance_r: v.stance_phase_rate.R, double_support_l: v.double_support_time.L, double_support_r: v.double_support_time.R }); }
      if (j.data.imu_sensor) { const v = j.data.imu_sensor.values; rec.imu.push({ subject_id: id, gait_cycle_l_s: v.gait_cycle.L, gait_cycle_r_s: v.gait_cycle.R, knee_flex_l: v.knee_flexion_max.L, knee_flex_r: v.knee_flexion_max.R, knee_ext_l: v.knee_extension_max.L, knee_ext_r: v.knee_extension_max.R, clearance_l_mm: v.foot_clearance.L, clearance_r_mm: v.foot_clearance.R }); }
    }
    const esc = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = rows => { const h = Object.keys(rows[0]); return [h.join(',')].concat(rows.map(r => h.map(k => esc(r[k])).join(','))).join('\n'); };
    return [
      { name: 'subjects.csv', text: csv(rec.subjects) },
      { name: 'insole_daily.csv', text: csv(rec.insole) },
      { name: 'gaitmat.csv', text: csv(rec.mat) },
      { name: 'imu.csv', text: csv(rec.imu) },
    ];
  }

  return { VERSION, ITEMS, PASS, FAIL, NA, VARS, DATASETS, CRITERIA, run, receive, verify, detectDataset, toCSV, injectErrors, INJECTED_EXPECT, toCSVStructure, repairText, parseCSV, clone, mean };
});
