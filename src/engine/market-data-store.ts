import type { AppConfig, Ticker, Trade, Orderbook } from '../types.js';

export class MarketDataStore {
  private readonly tickers = new Map<string, Ticker>();
  private readonly orderbooks = new Map<string, Orderbook>();
  private readonly trades = new Map<string, Trade[]>();
  private readonly maxWindowSec: number;

  constructor(config: AppConfig) {
    this.maxWindowSec = Math.max(
      60,
      config.MOMO_WINDOW_SEC,
      config.BREAKOUT_LOOKBACK_SEC,
    );
  }

  updateTicker(ticker: Ticker): void {
    this.tickers.set(ticker.code, ticker);
  }

  updateOrderbook(orderbook: Orderbook): void {
    this.orderbooks.set(orderbook.code, orderbook);
  }

  addTrade(trade: Trade): void {
    let arr = this.trades.get(trade.code);
    if (!arr) {
      arr = [];
      this.trades.set(trade.code, arr);
    }
    arr.push(trade);
    this.pruneOldTrades(trade.code);
  }

  private pruneOldTrades(market: string): void {
    const arr = this.trades.get(market);
    if (!arr) return;

    const cutoff = Date.now() - this.maxWindowSec * 1000;
    // Find the first index that's within the window
    let startIdx = 0;
    while (startIdx < arr.length && arr[startIdx]!.tradeTimestamp < cutoff) {
      startIdx++;
    }
    if (startIdx > 0) {
      arr.splice(0, startIdx);
    }
  }

  getTicker(market: string): Ticker | null {
    return this.tickers.get(market) ?? null;
  }

  getOrderbook(market: string): Orderbook | null {
    return this.orderbooks.get(market) ?? null;
  }

  getRecentTrades(market: string, windowSec: number): Trade[] {
    const arr = this.trades.get(market);
    if (!arr || arr.length === 0) return [];

    const cutoff = Date.now() - windowSec * 1000;
    return arr.filter((t) => t.tradeTimestamp >= cutoff);
  }

  getNotional(market: string, windowSec: number): number {
    const trades = this.getRecentTrades(market, windowSec);
    return trades.reduce((sum, t) => sum + t.tradePrice * t.tradeVolume, 0);
  }

  getAvgNotionalPerWindow(market: string, windowSec: number): number {
    // Compute average notional per windowSec chunk over the full buffer
    const arr = this.trades.get(market);
    if (!arr || arr.length === 0) return 0;

    const now = Date.now();
    const totalWindowMs = this.maxWindowSec * 1000;
    const chunkMs = windowSec * 1000;
    const numChunks = Math.floor(totalWindowMs / chunkMs);
    if (numChunks <= 0) return 0;

    let totalNotional = 0;
    for (const t of arr) {
      if (t.tradeTimestamp >= now - totalWindowMs) {
        totalNotional += t.tradePrice * t.tradeVolume;
      }
    }

    return totalNotional / numChunks;
  }

  getBuyRatio(market: string, windowSec: number): number {
    const trades = this.getRecentTrades(market, windowSec);
    if (trades.length === 0) return 0;

    const buyCount = trades.filter((t) => t.askBid === 'BID').length;
    return buyCount / trades.length;
  }

  getRecentHigh(market: string, lookbackSec: number): number {
    const trades = this.getRecentTrades(market, lookbackSec);
    if (trades.length === 0) return 0;

    return Math.max(...trades.map((t) => t.tradePrice));
  }

  getPriceChangeRate(market: string, windowSec: number): number {
    const trades = this.getRecentTrades(market, windowSec);
    if (trades.length < 2) return 0;

    const first = trades[0]!.tradePrice;
    const last = trades[trades.length - 1]!.tradePrice;
    if (first === 0) return 0;
    return (last - first) / first;
  }
}
