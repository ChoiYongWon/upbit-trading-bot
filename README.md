# Upbit 초단타 자동매매 봇

업비트 Open API 기반의 초단타(스캘핑) 자동매매 시스템입니다.
WebSocket으로 실시간 시세를 수신하고, 진입 조건 충족 시 시장가 매수 → 손절/익절 조건에 따라 자동 청산합니다.

---

## 작동 원리

### 데이터 수신

WebSocket으로 감시 종목의 3가지 데이터를 실시간 수신합니다.

| 데이터 | 용도 |
|--------|------|
| **ticker** | 현재가, 변동률 |
| **trade** | 개별 체결 (가격, 수량, 매수/매도 구분) |
| **orderbook** | 호가창 (스프레드 계산, 시장가 체결 시뮬레이션) |

### 진입 조건 (모두 충족 시 매수)

1. 호가 스프레드가 충분히 좁을 것
2. 최근 60초 체결대금이 기준 이상일 것
3. 최근 N초 체결대금이 평균 대비 급증했을 것 (모멘텀)
4. 매수 체결 비율이 기준 이상일 것
5. 가격이 상승 중일 것
6. 최근 N분 고가를 돌파했을 것 (브레이크아웃)
7. 현재 보유 포지션이 없을 것
8. 주문 가능 자금이 있을 것

### 청산 로직 (먼저 해당되는 조건으로 실행)

| 조건 | 동작 |
|------|------|
| **손절** | 진입가 대비 -0.6% → 전량 매도 |
| **1차 익절** | +0.6% → 50% 매도 |
| **2차 익절** | +1.2% → 30% 매도 |
| **트레일링** | 고점 대비 -0.5% 하락 → 잔량 매도 |
| **시간 손절** | 3분 경과 & 수익률 < 0.4% → 잔량 매도 |

### 안전장치

- **동시 포지션 1개** 제한 (절대 위반 불가)
- **운용 자금 Cap**: 설정한 금액 이상 절대 사용 안 함, 수익/손실에 따라 자동 조정
- **자금 잠금(reservedKRW)**: 주문 전 자금을 선점하여 이중 주문 방지
- **DRY_RUN 모드**: 실제 주문 없이 전략 검증 가능
- **BTC 변동성 필터**: BTC 급변 시 진입 차단
- **손절 후 쿨다운**: 연속 손절 방지 (기본 5분)

---

## 프로젝트 구조

```
src/
├── index.ts              # 진입점
├── config.ts             # 환경변수 로딩
├── types.ts              # 타입 정의
├── api/
│   ├── auth.ts           # JWT 인증 (HS256 + SHA512)
│   ├── rest-client.ts    # HTTP 클라이언트 + 레이트리밋
│   └── endpoints.ts      # 잔고조회, 주문, 마켓목록
├── ws/
│   ├── ws-manager.ts     # WebSocket 연결/재연결
│   └── ws-parser.ts      # 수신 메시지 파싱
├── engine/
│   ├── market-data-store.ts  # 시세 데이터 저장소
│   ├── signal-evaluator.ts   # 진입 조건 판단
│   ├── exit-manager.ts       # 청산 조건 판단
│   ├── position-manager.ts   # 포지션 상태 관리
│   └── trading-engine.ts     # 메인 엔진
├── capital/
│   └── capital-manager.ts    # 운용자금 관리 + 파일 저장
└── orders/
    ├── order-executor.ts     # 주문 실행 (LIVE/DRY_RUN)
    └── order-tracker.ts      # 주문 체결 추적
```

---

## 사용법

### 1. 설치

```bash
npm install
```

### 2. 환경변수 설정

```bash
cp .env.example .env
```

`.env` 파일을 열어 아래 항목을 수정합니다.

```env
# 필수: 업비트 API 키
UPBIT_ACCESS_KEY=your_access_key
UPBIT_SECRET_KEY=your_secret_key

# 감시 종목
WATCH_MARKETS=KRW-BTC,KRW-ETH

# 모드 (true=모의매매, false=실매매)
DRY_RUN=true

# 운용 자금
CAPITAL_CAP_KRW=100000
BASE_KRW_PER_TRADE=50000
```

나머지 설정값(진입 필터, 청산 비율 등)은 `.env.example`에 설명이 있습니다.

### 3. 실행

```bash
# 개발 모드 (tsx)
npm run dev

# 프로덕션
npm run build
npm start
```

### 4. 종료

`Ctrl+C`로 안전하게 종료됩니다. 열린 포지션이 있으면 경고 로그를 남깁니다.

---

## 주의사항

- 반드시 `DRY_RUN=true`로 충분히 테스트한 후 실매매를 진행하세요
- 업비트 API 키는 **출금 권한 없이** 발급하세요
- `.env` 파일은 절대 커밋하지 마세요 (`.gitignore`에 포함됨)
