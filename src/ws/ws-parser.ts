import type { Ticker, Trade, Orderbook, OrderbookUnit } from '../types.js';

/* eslint-disable @typescript-eslint/no-explicit-any */

export function parseWsMessage(raw: any): Ticker | Trade | Orderbook | null {
  const type = raw.type;

  if (type === 'ticker') {
    return parseTicker(raw);
  }
  if (type === 'trade') {
    return parseTrade(raw);
  }
  if (type === 'orderbook') {
    return parseOrderbook(raw);
  }
  return null;
}

function parseTicker(raw: any): Ticker {
  return {
    type: 'ticker',
    code: raw.code,
    tradePrice: raw.trade_price,
    openingPrice: raw.opening_price,
    highPrice: raw.high_price,
    lowPrice: raw.low_price,
    prevClosingPrice: raw.prev_closing_price,
    signedChangeRate: raw.signed_change_rate,
    accTradeVolume24h: raw.acc_trade_volume_24h,
    accTradePrice24h: raw.acc_trade_price_24h,
    timestamp: raw.timestamp,
  };
}

function parseTrade(raw: any): Trade {
  return {
    type: 'trade',
    code: raw.code,
    tradePrice: raw.trade_price,
    tradeVolume: raw.trade_volume,
    askBid: raw.ask_bid,
    tradeTimestamp: raw.timestamp,
    sequentialId: raw.sequential_id,
  };
}

function parseOrderbook(raw: any): Orderbook {
  const units: OrderbookUnit[] = (raw.orderbook_units ?? []).map((u: any) => ({
    askPrice: u.ask_price,
    askSize: u.ask_size,
    bidPrice: u.bid_price,
    bidSize: u.bid_size,
  }));

  return {
    type: 'orderbook',
    code: raw.code,
    totalAskSize: raw.total_ask_size,
    totalBidSize: raw.total_bid_size,
    units,
    timestamp: raw.timestamp,
  };
}
