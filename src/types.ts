// ─── Market Data Types ───────────────────────────────────────────────

export interface Ticker {
  type: 'ticker';
  code: string;
  tradePrice: number;
  openingPrice: number;
  highPrice: number;
  lowPrice: number;
  prevClosingPrice: number;
  signedChangeRate: number;
  accTradeVolume24h: number;
  accTradePrice24h: number;
  timestamp: number;
}

export interface Trade {
  type: 'trade';
  code: string;
  tradePrice: number;
  tradeVolume: number;
  askBid: 'ASK' | 'BID';
  tradeTimestamp: number;
  sequentialId: number;
}

export interface OrderbookUnit {
  askPrice: number;
  askSize: number;
  bidPrice: number;
  bidSize: number;
}

export interface Orderbook {
  type: 'orderbook';
  code: string;
  totalAskSize: number;
  totalBidSize: number;
  units: OrderbookUnit[];
  timestamp: number;
}

// ─── Order Types ─────────────────────────────────────────────────────

export type OrderSide = 'bid' | 'ask';
export type OrderType = 'limit' | 'price' | 'market';
export type OrderState = 'wait' | 'watch' | 'done' | 'cancel';

export interface OrderRequest {
  market: string;
  side: OrderSide;
  ord_type: OrderType;
  price?: string;
  volume?: string;
  identifier: string;
}

export interface OrderResponse {
  uuid: string;
  identifier: string;
  side: OrderSide;
  ord_type: OrderType;
  state: OrderState;
  market: string;
  volume: string;
  remaining_volume: string;
  executed_volume: string;
  price: string;
  locked: string;
  paid_fee: string;
  trades_count: number;
  created_at: string;
}

export interface AccountBalance {
  currency: string;
  balance: number;
  locked: number;
  avgBuyPrice: number;
}

// ─── Position Types ──────────────────────────────────────────────────

export type PositionStatus = 'pending_fill' | 'open' | 'closing' | 'closed';

export interface Position {
  market: string;
  entryPrice: number;
  quantity: number;
  remainingQty: number;
  entryTime: number;
  entryOrderId: string;
  highWaterMark: number;
  tp1Hit: boolean;
  tp2Hit: boolean;
  status: PositionStatus;
}

// ─── Signal Types ────────────────────────────────────────────────────

export interface SignalChecks {
  spreadOk: boolean;
  notionalOk: boolean;
  momentumOk: boolean;
  buyRatioOk: boolean;
  priceUpOk: boolean;
  breakoutOk: boolean;
  noPositionOk: boolean;
  capitalOk: boolean;
  btcFilterOk: boolean;
  cooldownOk: boolean;
}

export interface SignalResult {
  market: string;
  pass: boolean;
  timestamp: number;
  checks: SignalChecks;
}

export type ExitReason =
  | 'stop_loss'
  | 'take_profit_1'
  | 'take_profit_2'
  | 'trailing_stop'
  | 'time_stop';

export interface ExitSignal {
  reason: ExitReason;
  market: string;
  sellVolume: number;
  currentPrice: number;
}

// ─── Config Types ────────────────────────────────────────────────────

export interface AppConfig {
  UPBIT_ACCESS_KEY: string;
  UPBIT_SECRET_KEY: string;

  WATCH_MARKETS: string[];
  DRY_RUN: boolean;

  CAPITAL_CAP_KRW: number;
  CAPITAL_MIN_KRW: number;
  CAPITAL_PERSIST_PATH: string;
  BASE_KRW_PER_TRADE: number;

  SPREAD_MAX_BP: number;
  MIN_NOTIONAL_60S: number;
  MOMO_WINDOW_SEC: number;
  MOMO_MULTIPLIER: number;
  BUY_RATIO_MIN: number;
  PRICE_UP_MIN: number;
  BREAKOUT_LOOKBACK_SEC: number;

  STOP_LOSS_PCT: number;
  TAKE_PROFIT_PCT: number;
  TP1_PCT: number;
  TP1_QTY: number;
  TP2_PCT: number;
  TP2_QTY: number;
  TRAIL_PCT: number;
  MIN_PROFIT_PCT: number;
  TIME_STOP_SEC: number;

  BTC_FILTER: boolean;
  BTC_MARKET: string;
  BTC_VOL_STOP_PCT: number;

  COOLDOWN_SEC: number;

  LOG_LEVEL: string;
}

// ─── Capital Persistence ─────────────────────────────────────────────

export interface CapState {
  strategyCapKRW: number;
  cumulativePnL: number;
  lastUpdated: string;
}
