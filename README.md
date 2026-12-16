# StrideX-QC

**멀티모달 보행 생체신호 데이터를 대상자 단위로 검증하고 살펴보는 도구**

스마트 인솔 · 보행매트 · IMU 센서로 따로 수집된 근골격계 질환 보행 데이터를 대상자별로 묶습니다. 세 센서의 데이터가 같은 사람의 것인지, 측정값이 물리적으로 맞는지, 라벨이 임상 정보와 어긋나지 않는지를 확인합니다. 결과는 걷는 뼈 모형, 보행 측정값, 발바닥 압력 화면으로 보여 줍니다.

**바로 열기** · https://stridex.limminsik.ai.kr

![보행 분석 화면](docs/gait-analysis.jpg)

## 검증하는 것

| 항목 | 확인하는 내용 |
|---|---|
| ① 멀티모달 생체신호 ID 일치성 | 세 센서 파일의 대상자 식별자가 서로 맞는지, 빠진 센서가 없는지 |
| ② 보행 지표의 물리적 적합성 | 보폭과 보행 속도로 구한 보행 주기가 질환 분류군의 범위 안에 있는지 |
| ③ 라벨링 정합성 및 임상적 정확성 | 증상 · 진단 정보와 질환 분류 라벨이 서로 맞는지 |

데이터를 올리면 검증이 바로 수행됩니다.

## 화면

**보행 분석** — IMU 센서 · 보행매트

- 보행 재구성: 해부학적 뼈 모형이 측정값으로 다시 그린 보행 주기 1회를 걷습니다. 측면과 정면을 함께 보고, 끌어서 돌리거나 다리만 크게 볼 수 있습니다.
- 보행 측정값: 지지기 · 유각기, 무릎 굴곡 · 신전 각도, 항목별 좌 · 우 값을 정상 분류군 범위 위에 표시합니다.

![보행 측정값](docs/gait-measures.jpg)

**스마트 인솔**

- 측정 기간별 보행 주기
- 발바닥 압력 분포, 체중 분배 비율, 앞뒤 분포, 압력 중심
- 측정 기간별 변화

![스마트 인솔](docs/smart-insole.jpg)

보행 재구성의 걷는 모습과 무릎 각도 곡선은 측정된 동작이 아닙니다. 데이터에 기록된 요약 측정값으로 다시 그린 참고 화면입니다.

## 사용

<img src="docs/login.jpg" alt="로그인 화면" width="560">

- **예시 데이터로 둘러보기** — 계정 없이 예시 데이터로 모든 화면을 볼 수 있습니다.
- **업로드** — JSON · CSV 파일이나 폴더를 올립니다. 올린 파일은 브라우저 안에서만 처리되고 서버로 보내지 않습니다.
- **Login** — 관리자 계정으로 서버에 둔 데이터셋을 불러옵니다. 계정 확인은 서버가 하고, `index.html`에는 계정 정보가 들어 있지 않습니다.

설치는 필요 없습니다. `index.html` 하나로 동작합니다.

## 개발

```
python build.py              # src/ + dataset/ → index.html
node tests/test_engine.js    # 검증 엔진 시험
node tests/test_gait.js      # 보행 재구성 시험
```

```
src/        화면 · 검증 엔진 · 보행 재구성 · 뼈 모형
tools/      뼈 모형 · 관절 위치 자료를 만드는 스크립트
dataset/    예시 데이터
tests/      시험
docs/       README 화면 캡처
```

## 특허 · 저작권

대한민국 특허출원 10-2026-0109940 「멀티모달 생체신호 데이터 품질을 위한 의미정확성 검증 장치 및 방법」

© 2026 DAC Lab, Gachon University · Minsik Lim

## 사용한 공개 자료

- three.js r170 — MIT License, © three.js authors
- OpenSim Gait 2392 모델의 뼈 형상 — Delp S.L., Loan J.P., Hoy M.G., Zajac F.E., Topp E.L., Rosen J.M., Thelen D.G., Anderson F.C., Seth A. · Creative Commons Attribution 3.0 (https://creativecommons.org/licenses/by/3.0/) · opensim-org/opensim-models. 바꾼 점: 뼈 형상을 분절별로 묶고 좌표계를 바꿔 `src/skeleton.js`로 변환, 화면에서 대상자의 관절 위치에 맞춰 크기 · 방향 조정
- MakeHuman 기본 메시 · 기본 뼈대 · 체형 대상(성별) — CC0 1.0 (makehumancommunity/makehuman, makehumancommunity/mpfb2). 여성 · 남성 체형의 관절 위치 · 머리 가운데 · 발 치수만 뽑아 `src/body.js`로 변환
