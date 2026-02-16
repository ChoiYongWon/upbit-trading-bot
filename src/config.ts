import 'dotenv/config';
import type { AppConfig } from './types.js';

function requireEnv(key: string): string {
  const val = process.env[key];
  if (val === undefined || val === '') {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return val;
}

function envFloat(key: string, fallback?: number): number {
  const raw = process.env[key];
  if (raw === undefined || raw === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`Missing required environment variable: ${key}`);
  }
  const n = Number(raw);
  if (Number.isNaN(n)) {
    throw new Error(`Invalid number for ${key}: ${raw}`);
  }
  return n;
}

function envBool(key: string, fallback: boolean): boolean {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  return raw.toLowerCase() === 'true';
}

export function loadConfig(): AppConfig {
  const config: AppConfig = {
    UPBIT_ACCESS_KEY: requireEnv('UPBIT_ACCESS_KEY'),
    UPBIT_SECRET_KEY: requireEnv('UPBIT_SECRET_KEY'),

    WATCH_MARKETS: requireEnv('WATCH_MARKETS')
      .split(',')
      .map((m) => m.trim().toUpperCase())
      .filter(Boolean),

    DRY_RUN: envBool('DRY_RUN', true),

    CAPITAL_CAP_KRW: envFloat('CAPITAL_CAP_KRW'),
    CAPITAL_MIN_KRW: envFloat('CAPITAL_MIN_KRW', 0),
    CAPITAL_PERSIST_PATH: process.env['CAPITAL_PERSIST_PATH'] || './data/cap.json',
    BASE_KRW_PER_TRADE: envFloat('BASE_KRW_PER_TRADE'),

    SPREAD_MAX_BP: envFloat('SPREAD_MAX_BP'),
    MIN_NOTIONAL_60S: envFloat('MIN_NOTIONAL_60S'),
    MOMO_WINDOW_SEC: envFloat('MOMO_WINDOW_SEC'),
    MOMO_MULTIPLIER: envFloat('MOMO_MULTIPLIER'),
    BUY_RATIO_MIN: envFloat('BUY_RATIO_MIN'),
    PRICE_UP_MIN: envFloat('PRICE_UP_MIN'),
    BREAKOUT_LOOKBACK_SEC: envFloat('BREAKOUT_LOOKBACK_SEC'),

    STOP_LOSS_PCT: envFloat('STOP_LOSS_PCT'),
    TAKE_PROFIT_PCT: envFloat('TAKE_PROFIT_PCT'),
    TP1_PCT: envFloat('TP1_PCT'),
    TP1_QTY: envFloat('TP1_QTY'),
    TP2_PCT: envFloat('TP2_PCT'),
    TP2_QTY: envFloat('TP2_QTY'),
    TRAIL_PCT: envFloat('TRAIL_PCT'),
    MIN_PROFIT_PCT: envFloat('MIN_PROFIT_PCT'),
    TIME_STOP_SEC: envFloat('TIME_STOP_SEC'),

    BTC_FILTER: envBool('BTC_FILTER', true),
    BTC_MARKET: process.env['BTC_MARKET'] || 'KRW-BTC',
    BTC_VOL_STOP_PCT: envFloat('BTC_VOL_STOP_PCT', 0.007),

    COOLDOWN_SEC: envFloat('COOLDOWN_SEC', 300),

    LOG_LEVEL: process.env['LOG_LEVEL'] || 'info',
  };

  if (config.WATCH_MARKETS.length === 0) {
    throw new Error('WATCH_MARKETS must contain at least one market');
  }

  return Object.freeze(config);
}
