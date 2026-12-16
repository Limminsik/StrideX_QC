"""OpenSim Gait 2392 모델의 뼈 모형(.vtp)을 보행 화면용 자료로 묶음: 골반 · 넓적다리뼈 · 정강뼈와 종아리뼈 · 발 · 발가락 · 몸통(척추 · 갈비뼈 · 머리뼈).
Gait 2392: Delp S.L., Loan J.P., Hoy M.G., Zajac F.E., Topp E.L., Rosen J.M., Thelen D.G., Anderson F.C., Seth A. — CC BY 3.0
사용: python tools/build_skeleton.py <opensim-models> src/skeleton.js
좌표: OpenSim (x 앞 · y 위 · z 오른쪽) → 화면 모형 (x 왼쪽 · y 위 · z 앞)
"""
import json, base64, sys, xml.etree.ElementTree as ET
import numpy as np
ROOT, OUT = sys.argv[1:3]; G = ROOT + '/Geometry/'
def vtp(name):
    piece = ET.parse(G + name + '.vtp').getroot().find('.//Piece')
    pts = np.array(piece.find('Points/DataArray').text.split(), float).reshape(-1, 3); conn = off = None
    for d in piece.find('Polys').findall('DataArray'):
        if d.get('Name') == 'connectivity': conn = np.array(d.text.split(), int)
        if d.get('Name') == 'offsets': off = np.array(d.text.split(), int)
    tris = []; s = 0
    for e in off:
        p = conn[s:e]; s = e
        for i in range(1, len(p) - 1): tris.append((p[0], p[i], p[i + 1]))
    return pts, np.array(tris)
my = lambda p: np.stack([-p[..., 2], p[..., 1], p[..., 0]], -1)       # 좌표 바꾸기
def join(parts):              # [(파일, 몸 좌표계에서의 이동)] → 한 덩어리
    P = []; T = []; n = 0
    for name, shift in parts:
        p, t = vtp(name); P.append(my(p + np.array(shift))); T.append(t + n); n += len(p)
    return np.concatenate(P), np.concatenate(T)
sub = np.array([-0.04877, -0.04195, 0.00792]); mtp = np.array([0.1788, -0.002, 0.00108]); mz = np.array([1, 1, -1])
SEG = {
    'pelvis': join([('sacrum', (0, 0, 0)), ('pelvis', (0, 0, 0)), ('l_pelvis', (0, 0, 0))]),
    'femurR': join([('femur_r', (0, 0, 0))]), 'femurL': join([('femur_l', (0, 0, 0))]),
    'shankR': join([('tibia_r', (0, 0, 0)), ('fibula', (0, 0, 0))]), 'shankL': join([('tibia_l', (0, 0, 0)), ('l_fibula', (0, 0, 0))]),
    'footR': join([('talus', (0, 0, 0)), ('foot', sub)]), 'toesR': join([('bofoot', sub + mtp)]),
    'footL': join([('l_talus', (0, 0, 0)), ('l_foot', sub * mz)]), 'toesL': join([('l_bofoot', (sub + mtp) * mz)]),
    'torso': join([('hat_spine', (0, 0, 0)), ('hat_ribs', (0, 0, 0)), ('hat_skull', (0, 0, 0)), ('hat_jaw', (0, 0, 0))]),
}
e = lambda a: base64.b64encode(np.ascontiguousarray(a).tobytes()).decode()
Q = 20000                                                             # 0.05 mm 단위
out = {'q': Q, 'seg': {}, 'anchor': {                                 # 관절 위치 (각 몸 좌표계, 화면 모형 좌표)
    'hipR': my(np.array([-0.0707, -0.0661, 0.0835])).tolist(), 'hipL': my(np.array([-0.0707, -0.0661, -0.0835])).tolist(),
    'back': my(np.array([-0.1007, 0.0815, 0.0])).tolist(),
    'knee': my(np.array([-0.0045, -0.396, 0.0])).tolist(),            # 무릎 각도 0에서 넓적다리뼈 좌표계의 정강뼈 원점
    'ankle': my(np.array([0.0, -0.43, 0.0])).tolist(),
    'mtpR': my(sub + mtp).tolist(), 'mtpL': my((sub + mtp) * mz).tolist(),      # 발허리발가락 관절 (발목 좌표계)
    'skull': my((lambda p: (p.min(0) + p.max(0)) / 2)(vtp('hat_skull')[0])).tolist()}}   # 머리뼈 가운데 (몸통 좌표계)
for k, (p, t) in SEG.items():
    out['seg'][k] = {'n': len(p), 'v': e(np.round(p * Q).astype('<i2')), 'i': e(t.astype('<u2')), 'mn': p.min(0).round(5).tolist(), 'mx': p.max(0).round(5).tolist()}
    print(k, len(p), len(t), p.min(0).round(3), p.max(0).round(3))
out['src'] = 'OpenSim Gait 2392 model geometry — Delp et al., CC BY 3.0'
open(OUT, 'w').write('/* 뼈 모형: OpenSim Gait 2392 모델의 뼈 형상 (Delp S.L. 외, CC BY 3.0 — https://creativecommons.org/licenses/by/3.0/) 을 분절별로 묶고 좌표를 바꾼 것 */\nwindow.SX_SKEL = ' + json.dumps(out, separators=(',', ':')) + ';\n')
print('bytes', len(open(OUT).read()))
