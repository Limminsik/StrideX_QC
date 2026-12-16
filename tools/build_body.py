"""MakeHuman 기본 메시 · 뼈대 · 체형 대상(CC0)에서 여성 · 남성 체형의 관절 위치 · 머리 가운데 · 발 치수만 뽑음 (뼈 모형을 놓을 자리).
사용: python tools/build_body.py <makehuman>/makehuman/data <mpfb2>/src/mpfb/data/targets/macrodetails src/body.js
"""
import json, gzip, sys, functools
import numpy as np
MH, TG, OUT = sys.argv[1:4]
V = []; F = []; grp = None
for line in open(MH + '/3dobjs/base.obj'):
    if line.startswith('v '): V.append([float(t) for t in line.split()[1:4]])
    elif line.startswith('g '): grp = line.split()[1]
    elif line.startswith('f ') and grp == 'body': F.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
V = np.array(V) / 10; body = np.unique(np.array(F))                 # dm → m

@functools.lru_cache(None)
def target(name):
    d = np.zeros_like(V)
    for l in gzip.open(f'{TG}/{name}.target.gz', 'rt'):
        p = l.split()
        if len(p) == 4 and not l.startswith('#'): d[int(p[0])] = [float(x) / 10 for x in p[1:]]
    return d
def shape(sex):               # MakeHuman의 기본 조합: 성별 대상 + 세 얼굴형 대상의 평균
    s = V + target(f'universal-{sex}-young-averagemuscle-averageweight')
    for r in ('caucasian', 'asian', 'african'): s = s + target(f'{r}-{sex}-young') / 3
    return s
sk = json.load(open(MH + '/rigs/default.mhskel')); B = sk['bones']
KEEP = ['root', 'spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01', 'neck02', 'neck03', 'head']
for s in ('L', 'R'):
    KEEP += [f'pelvis.{s}', f'upperleg01.{s}', f'upperleg02.{s}', f'lowerleg01.{s}', f'lowerleg02.{s}', f'foot.{s}',
             f'clavicle.{s}', f'shoulder01.{s}', f'upperarm01.{s}', f'upperarm02.{s}', f'lowerarm01.{s}', f'lowerarm02.{s}', f'wrist.{s}']
def kept(b):
    while b not in KEEP: b = B[b]['parent']
    return b
W = json.load(open(MH + '/rigs/default_weights.mhw'))['weights']
top = {}                                                             # 정점마다 가장 크게 따르는 뼈
for b, lst in W.items():
    for vi, w in lst:
        if w > top.get(vi, ('', 0))[1]: top[vi] = (kept(b), w)
foot = [v for v in body if top.get(v, ('', 0))[0] == 'foot.L']
out = {'bones': [{'n': b, 'p': KEEP.index(kept(B[b]['parent'])) if B[b]['parent'] else -1} for b in KEEP]}
for key, sex in (('F', 'female'), ('M', 'male')):
    S = shape(sex); y0 = S[body][:, 1].min(); off = np.array([0, y0, 0])
    H = {b: S[sk['joints'][B[b]['head']]].mean(0) - off for b in KEEP}
    z = S[foot][:, 2]
    hv = S[[v for v in body if top.get(v, ('', 0))[0] == 'head']] - off; hc = (hv.min(0) + hv.max(0)) / 2
    out[key] = {'headC': [0, round(float(hc[1] + 0.012), 5), round(float(hc[2] - 0.006), 5)], 'h': [[round(float(x), 5) for x in H[b]] for b in KEEP], 'height': round(float(S[body][:, 1].max() - y0), 5),
                'foot': round(float(z.max() - z.min()), 5), 'hb': round(float((H['foot.L'][2] - z.min()) / (z.max() - z.min())), 4)}
    print(key, 'height', out[key]['height'], 'foot', out[key]['foot'], 'hb', out[key]['hb'], 'hip', H['upperleg01.L'].round(3), 'knee', H['lowerleg01.L'].round(3), 'ankle', H['foot.L'].round(3))
out['src'] = 'MakeHuman base mesh · default rig/weights · macro targets (CC0)'
open(OUT, 'w').write('/* 관절 위치 · 머리 가운데 · 발 치수: MakeHuman 기본 메시 · 기본 뼈대 · 체형 대상 (CC0)의 여성 · 남성 체형에서 잰 값 */\nwindow.SX_BODY = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('bytes', len(open(OUT).read()))
