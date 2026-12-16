// 시험: node tests/test_engine.js
const fs = require('fs'), path = require('path');
const SX = require('../src/engine.js');
const dir = path.join(__dirname, '../dataset');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => ({ name: f, text: fs.readFileSync(path.join(dir, f), 'utf8') }));
let failures = 0;
const check = (cond, msg) => { if (!cond) { failures++; console.log('  ✗ ' + msg); } };
const table = out => out.results.map(r => `${r.id.padEnd(9)} ${String(r.label).padEnd(2)} ${String(r.group).padEnd(6)} ① ${r.v1.verdict.padEnd(7)} ② ${r.v2.verdict.padEnd(7)} (${r.v2.mean == null ? '-' : r.v2.mean.toFixed(3)}) ③ ${r.v3.verdict.padEnd(7)} ${r.status}`).join('\n');

// 0) 원본 NIA 데이터: 모두 적합
const base = SX.run(files);
console.log('[원본 NIA 데이터]  설정:', base.dataset.id); console.log(table(base));
for (const r of base.results) for (const k of ['v1', 'v2', 'v3']) check(r[k].verdict === SX.PASS, `원본 ${r.id} ${k} 적합이어야 함 → ${r[k].verdict}`);
check(base.results.every(r => !r.v2.timeseries.flags.length), '원본 데이터에 시계열 이상이 없어야 함');

// 1) 오류 넣기
const inj = SX.run(SX.injectErrors(files));
console.log('\n[오류 넣기]'); console.log(table(inj));
for (const [id, exp] of Object.entries(SX.INJECTED_EXPECT)) {
  const r = inj.results.find(x => x.id === id);
  check(!!r, `${id} 결과가 있어야 함`); if (!r) continue;
  for (const k of ['v1', 'v2', 'v3']) check(r[k].verdict === exp[k], `오류 넣기 ${id} ${k}: 기대 ${exp[k]} → ${r[k].verdict}`);
}
check(inj.results.length === Object.keys(SX.INJECTED_EXPECT).length, '오류 넣기 대상자 수');
const r046 = inj.results.find(x => x.id === 'SUBJ_046');
check(r046.v2.timeseries.flags.length === 1 && r046.v2.timeseries.flags[0].label === 'Day 10', 'SUBJ_046 Day 10 시계열 이상');
console.log('  SUBJ_046 Day 10 보행 주기:', r046.v2.gc.series[9].value.toFixed(2), 's');
for (const id of ['SUBJ_045', 'SUBJ_455']) console.log('  ' + id + ' ①:', inj.results.find(x => x.id === id).v1.reasons.concat(inj.results.find(x => x.id === id).v1.hints).join(' | '));
for (const id of ['SUBJ_047', 'SUBJ_039']) console.log('  ' + id + ' ③:', inj.results.find(x => x.id === id).v3.reasons.join(' | '));

// 2) 형식 바꾸기: 같은 값을 CSV 구조로
const csvFiles = SX.toCSVStructure(files);
const alt = SX.run(csvFiles);
console.log('\n[형식 바꾸기]  설정:', alt.dataset.id);
console.log(table(alt));
for (const r of base.results) {
  const a = alt.results.find(x => x.id === r.id);
  check(!!a, `형식 바꾸기 ${r.id} 결과`); if (!a) continue;
  for (const k of ['v1', 'v2', 'v3']) check(a[k].verdict === r[k].verdict, `형식 바꾸기 ${r.id} ${k} 같아야 함`);
  check(Math.abs(a.v2.mean - r.v2.mean) < 1e-6, `형식 바꾸기 ${r.id} 평균 보행 주기 같아야 함 (${a.v2.mean} vs ${r.v2.mean})`);
}
// 형식 바꾸기 + 오류 넣기
const altInj = SX.run(SX.toCSVStructure(SX.injectErrors(files)));
for (const r of inj.results) { const a = altInj.results.find(x => x.id === r.id); for (const k of ['v1','v2','v3']) check(a && a[k].verdict === r[k].verdict, `형식 바꾸기+오류 넣기 ${r.id} ${k}`); }

// 3) 한글 깨짐 복원
const broken = JSON.parse(fs.readFileSync(path.join(dir, 'lb_02_insole_045.json'), 'utf8'));
const mojibake = s => Buffer.from(s, 'utf8').toString('latin1').split('').map(c => { const o = c.charCodeAt(0); const m = {0x80:'€',0x82:'‚',0x83:'ƒ',0x84:'„',0x85:'…',0x86:'†',0x87:'‡',0x88:'ˆ',0x89:'‰',0x8A:'Š',0x8B:'‹',0x8C:'Œ',0x8E:'Ž',0x91:'‘',0x92:'’',0x93:'“',0x94:'”',0x95:'•',0x96:'–',0x97:'—',0x98:'˜',0x99:'™',0x9A:'š',0x9B:'›',0x9C:'œ',0x9E:'ž',0x9F:'Ÿ'}; return m[o] || c; }).join('');
broken.labels.diagnosis_text = mojibake(broken.labels.diagnosis_text); broken.meta.patient.symptom = mojibake(broken.meta.patient.symptom);
check(SX.repairText(broken.labels.diagnosis_text).text === '관절염 증상으로 보행 시 좌우 균형이 맞지 않음', '한글 깨짐 복원');
check(SX.repairText('\u00ec\u2014\u2020\u00ec\u009d\u0152').text === '없음', '깨진 글자 「ì—†ìŒ」 복원');

// 판정 설명 문장
for (const r of inj.results) console.log('  ' + r.id.padEnd(9) + ' ① ' + r.v1.message + '\n            ② ' + r.v2.message + '\n            ③ ' + r.v3.message);
check(inj.results.every(r => r.v1.message && r.v2.message && r.v3.message), '모든 판정에 설명 문장');

// 4) CSV
const csv = SX.toCSV(inj);
check(csv.split('\r\n').length === inj.results.length + 1, 'CSV 행 수');
console.log('\nCSV 머리글:', csv.split('\r\n')[0].slice(1));
console.log(failures ? `\n실패 ${failures}건` : '\n모든 시험 통과');
process.exit(failures ? 1 : 0);
