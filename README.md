# StrideX-QC

멀티모달 보행 생체신호 데이터의 대상자 단위 검증 · 열람 도구

https://stridex.limminsik.ai.kr

![보행 분석](docs/gait-analysis.jpg)

## 검증 항목

| 항목 | 내용 |
|---|---|
| ① ID 일치성 | 스마트 인솔 · 보행매트 · IMU 센서 간 대상자 식별자 일치, 센서 누락 여부 |
| ② 물리적 적합성 | 보폭 · 보행 속도 기반 보행 주기의 질환 분류군 범위 내 여부 |
| ③ 라벨링 정합성 | 증상 · 진단 정보와 질환 분류 라벨의 일치 |

## 화면

| 탭 | 내용 |
|---|---|
| 보행 분석 | 뼈 모형 보행 재구성(측면 · 정면), 지지기 · 유각기, 무릎 굴곡 · 신전 각도, 항목별 좌 · 우 측정값 |
| 스마트 인솔 | 측정 기간별 보행 주기, 발바닥 압력 분포, 체중 분배, 측정 기간별 변화 |

보행 재구성은 요약 측정값으로 다시 그린 참고 동작이며, 실제 측정 동작이 아님.

![보행 측정값](docs/gait-measures.jpg)
![스마트 인솔](docs/smart-insole.jpg)

## 사용

<img src="docs/login.jpg" alt="로그인" width="520">

- 예시 데이터로 둘러보기: 계정 없이 예시 데이터 열람
- 업로드: JSON · CSV 파일 또는 폴더, 브라우저 안에서만 처리
- Login: 관리자 계정으로 서버 데이터셋 불러오기 (계정 확인은 서버에서 수행)

설치 없이 `index.html` 하나로 동작.

## 개발

```
python build.py              # src/ · dataset/ → index.html
node tests/test_engine.js
node tests/test_gait.js
```

## 특허 · 저작권

대한민국 특허출원 10-2026-0109940 「멀티모달 생체신호 데이터 품질을 위한 의미정확성 검증 장치 및 방법」

© 2026 DAC Lab, Gachon University · Minsik Lim

## 사용한 공개 자료

- three.js r170 — MIT License, © three.js authors
- OpenSim Gait 2392 모델 뼈 형상 — Delp S.L., Loan J.P., Hoy M.G., Zajac F.E., Topp E.L., Rosen J.M., Thelen D.G., Anderson F.C., Seth A. · CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/) · opensim-org/opensim-models. 분절별 묶음 · 좌표계 변환 후 `src/skeleton.js`로 사용, 화면에서 대상자 관절 위치에 맞춰 크기 · 방향 조정
- MakeHuman 기본 메시 · 뼈대 · 체형(성별) — CC0 1.0 (makehumancommunity/makehuman, makehumancommunity/mpfb2). 관절 위치 · 머리 가운데 · 발 치수만 `src/body.js`로 변환
