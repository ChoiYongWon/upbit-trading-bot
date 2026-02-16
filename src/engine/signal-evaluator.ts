import type { Logger } from 'pino';
import type { AppConfig, SignalResult, SignalChecks } from '../types.js';
import type { MarketDataStore } from './market-data-store.js';
import type { PositionManager } from './position-manager.js';
import type { CapitalManager } from '../capital/capital-manager.js';
import { basisPoints } from '../utils/helpers.js';

const MIN_ORDER_KRW = 5000;

export class SignalEvaluator {
  private readonly config: AppConfig;
  private readonly store: MarketDataStore;
  private readonly positionManager: PositionManager;
  private readonly capitalManager: CapitalManager;
  private readonly logger: Logger;
  private lastStopLossTime = 0;

  constructor(
    config: AppConfig,
    store: MarketDataStore,
    positionManager: PositionManager,
    capitalManager: CapitalManager,
    logger: Logger,
  ) {
    this.config = config;
    this.store = store;
    this.positionManager = positionManager;
    this.capitalManager = capitalManager;
    this.logger = logger;
  }

  recordStopLoss(): void {
    this.lastStopLossTime = Date.now();
  }

  evaluate(market: string, realKrwBalance: number): SignalResult {
    const now = Date.now();
    const checks: SignalChecks = {
      spreadOk: false,
      notionalOk: false,
      momentumOk: false,
      buyRatioOk: false,
      priceUpOk: false,
      breakoutOk: false,
      noPositionOk: false,
      capitalOk: false,
      btcFilterOk: false,
      cooldownOk: false,
    };

    // 7. No current position
    checks.noPositionOk = !this.positionManager.hasPosition();
    if (!checks.noPositionOk) {
      return this.result(market, false, now, checks);
    }

    // 10. Cooldown after stop loss
    const elapsed = (now - this.lastStopLossTime) / 1000;
    checks.cooldownOk = elapsed >= this.config.COOLDOWN_SEC;
    if (!checks.cooldownOk) {
      return this.result(market, false, now, checks);
    }

    // 8. Capital check
    const available = this.capitalManager.getAvailable(realKrwBalance);
    checks.capitalOk = available >= MIN_ORDER_KRW;
    if (!checks.capitalOk) {
      return this.result(market, false, now, checks);
    }

    // 9. BTC volatility filter
    if (this.config.BTC_FILTER) {
      const btcTicker = this.store.getTicker(this.config.BTC_MARKET);
      if (btcTicker) {
        const absChange = Math.abs(btcTicker.signedChangeRate);
        checks.btcFilterOk = absChange <= this.config.BTC_VOL_STOP_PCT;
      } else {
        checks.btcFilterOk = true; // no data yet, allow
      }
    } else {
      checks.btcFilterOk = true;
    }
    if (!checks.btcFilterOk) {
      return this.result(market, false, now, checks);
    }

    // 1. Spread check
    const orderbook = this.store.getOrderbook(market);
    if (!orderbook || orderbook.units.length === 0) {
      return this.result(market, false, now, checks);
    }
    const bestAsk = orderbook.units[0]!.askPrice;
    const bestBid = orderbook.units[0]!.bidPrice;
    const spreadBp = basisPoints(bestAsk, bestBid);
    checks.spreadOk = spreadBp <= this.config.SPREAD_MAX_BP;
    if (!checks.spreadOk) {
      return this.result(market, false, now, checks);
    }

    // 2. 60s notional
    const notional60s = this.store.getNotional(market, 60);
    checks.notionalOk = notional60s >= this.config.MIN_NOTIONAL_60S;
    if (!checks.notionalOk) {
      return this.result(market, false, now, checks);
    }

    // 3. Momentum
    const momoNotional = this.store.getNotional(market, this.config.MOMO_WINDOW_SEC);
    const avgNotional = this.store.getAvgNotionalPerWindow(market, this.config.MOMO_WINDOW_SEC);
    checks.momentumOk = avgNotional > 0 && momoNotional >= avgNotional * this.config.MOMO_MULTIPLIER;
    if (!checks.momentumOk) {
      return this.result(market, false, now, checks);
    }

    // 4. Buy ratio
    const buyRatio = this.store.getBuyRatio(market, 60);
    checks.buyRatioOk = buyRatio >= this.config.BUY_RATIO_MIN;
    if (!checks.buyRatioOk) {
      return this.result(market, false, now, checks);
    }

    // 5. Price up
    const ticker = this.store.getTicker(market);
    if (!ticker) {
      return this.result(market, false, now, checks);
    }
    checks.priceUpOk = ticker.signedChangeRate >= this.config.PRICE_UP_MIN;
    if (!checks.priceUpOk) {
      return this.result(market, false, now, checks);
    }

    // 6. Breakout
    const recentHigh = this.store.getRecentHigh(market, this.config.BREAKOUT_LOOKBACK_SEC);
    checks.breakoutOk = recentHigh > 0 && ticker.tradePrice >= recentHigh;
    if (!checks.breakoutOk) {
      return this.result(market, false, now, checks);
    }

    // All checks passed
    this.logger.info(
      { market, spreadBp, notional60s, momoNotional, buyRatio, price: ticker.tradePrice },
      'signal.pass',
    );

    return this.result(market, true, now, checks);
  }

  private result(
    market: string,
    pass: boolean,
    timestamp: number,
    checks: SignalChecks,
  ): SignalResult {
    return { market, pass, timestamp, checks };
  }
}
