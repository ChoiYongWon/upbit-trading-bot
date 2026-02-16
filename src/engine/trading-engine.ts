import type { Logger } from 'pino';
import type { AppConfig, Ticker, Trade, Orderbook, ExitSignal } from '../types.js';
import type { UpbitRestClient } from '../api/rest-client.js';
import { getKrwBalance, getMarkets } from '../api/endpoints.js';
import { WsManager } from '../ws/ws-manager.js';
import { MarketDataStore } from './market-data-store.js';
import { SignalEvaluator } from './signal-evaluator.js';
import { ExitManager } from './exit-manager.js';
import { PositionManager } from './position-manager.js';
import { CapitalManager } from '../capital/capital-manager.js';
import { OrderExecutor } from '../orders/order-executor.js';
import { OrderTracker } from '../orders/order-tracker.js';
import { roundKrw } from '../utils/helpers.js';

export class TradingEngine {
  private readonly config: AppConfig;
  private readonly logger: Logger;
  private readonly restClient: UpbitRestClient;
  private readonly wsManager: WsManager;
  private readonly store: MarketDataStore;
  private readonly signalEvaluator: SignalEvaluator;
  private readonly exitManager: ExitManager;
  private readonly positionManager: PositionManager;
  private readonly capitalManager: CapitalManager;
  private readonly orderExecutor: OrderExecutor;
  private readonly orderTracker: OrderTracker;

  private running = false;
  private processing = false;
  private cachedKrwBalance = 0;
  private balanceRefreshTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    config: AppConfig,
    logger: Logger,
    restClient: UpbitRestClient,
  ) {
    this.config = config;
    this.logger = logger;
    this.restClient = restClient;

    this.wsManager = new WsManager(config, logger);
    this.store = new MarketDataStore(config);
    this.positionManager = new PositionManager(logger);
    this.capitalManager = new CapitalManager(config, logger);
    this.signalEvaluator = new SignalEvaluator(
      config, this.store, this.positionManager, this.capitalManager, logger,
    );
    this.exitManager = new ExitManager(config, logger);
    this.orderExecutor = new OrderExecutor(
      config, restClient, this.positionManager, this.capitalManager, this.store, logger,
    );
    this.orderTracker = new OrderTracker(restClient, logger);
  }

  async start(): Promise<void> {
    this.logger.info(
      { mode: this.config.DRY_RUN ? 'DRY_RUN' : 'LIVE', markets: this.config.WATCH_MARKETS },
      'engine.starting',
    );

    // Validate markets
    if (!this.config.DRY_RUN) {
      const allMarkets = await getMarkets(this.restClient);
      for (const m of this.config.WATCH_MARKETS) {
        if (!allMarkets.includes(m)) {
          throw new Error(`Market ${m} not found on Upbit`);
        }
      }
    }

    // Fetch initial KRW balance
    if (!this.config.DRY_RUN) {
      this.cachedKrwBalance = await getKrwBalance(this.restClient);
    } else {
      this.cachedKrwBalance = this.config.CAPITAL_CAP_KRW;
    }
    this.logger.info({ krwBalance: this.cachedKrwBalance }, 'engine.initial_balance');

    // Periodically refresh balance (every 10s for LIVE)
    if (!this.config.DRY_RUN) {
      this.balanceRefreshTimer = setInterval(async () => {
        try {
          this.cachedKrwBalance = await getKrwBalance(this.restClient);
        } catch (err) {
          this.logger.warn({ err }, 'engine.balance_refresh_failed');
        }
      }, 10_000);
    }

    // Wire WebSocket events
    this.wsManager.on('ticker', (ticker: Ticker) => {
      this.store.updateTicker(ticker);
      this.onTickerUpdate(ticker);
    });

    this.wsManager.on('trade', (trade: Trade) => {
      this.store.addTrade(trade);
      void this.onTradeUpdate(trade);
    });

    this.wsManager.on('orderbook', (orderbook: Orderbook) => {
      this.store.updateOrderbook(orderbook);
    });

    // Connect WebSocket
    await this.wsManager.connect();
    this.running = true;

    this.logger.info('engine.started');
  }

  async stop(): Promise<void> {
    this.running = false;

    if (this.balanceRefreshTimer) {
      clearInterval(this.balanceRefreshTimer);
      this.balanceRefreshTimer = null;
    }

    this.wsManager.close();

    if (this.positionManager.hasPosition()) {
      const pos = this.positionManager.getPosition()!;
      this.logger.warn(
        { market: pos.market, entryPrice: pos.entryPrice, remainingQty: pos.remainingQty },
        'engine.shutdown_with_open_position',
      );
    }

    this.logger.info('engine.stopped');
  }

  private onTickerUpdate(ticker: Ticker): void {
    // Update high water mark if we have a position in this market
    const pos = this.positionManager.getPosition();
    if (pos && pos.market === ticker.code) {
      this.positionManager.updateHighWaterMark(ticker.tradePrice);
    }
  }

  private async onTradeUpdate(trade: Trade): Promise<void> {
    if (!this.running || this.processing) return;

    this.processing = true;
    try {
      const pos = this.positionManager.getPosition();

      if (pos) {
        // Update high water mark
        if (trade.code === pos.market) {
          this.positionManager.updateHighWaterMark(trade.tradePrice);
          await this.checkExits(pos, trade.tradePrice);
        }
      } else {
        // Check entry signals for each watched market
        await this.checkEntries();
      }
    } catch (err) {
      this.logger.error({ err }, 'engine.trade_handler_error');
    } finally {
      this.processing = false;
    }
  }

  private async checkExits(
    pos: ReturnType<PositionManager['getPosition']> & {},
    currentPrice: number,
  ): Promise<void> {
    const exitSignal = this.exitManager.evaluate(pos, currentPrice);
    if (!exitSignal) return;

    await this.executeExit(exitSignal, currentPrice);
  }

  private async executeExit(exitSignal: ExitSignal, currentPrice: number): Promise<void> {
    const pos = this.positionManager.getPosition();
    if (!pos) return;

    const response = await this.orderExecutor.executeSell(
      exitSignal.market,
      exitSignal.sellVolume,
      exitSignal.reason,
    );

    if (!response) return;

    // Track fill for LIVE mode
    if (!this.config.DRY_RUN) {
      await this.orderTracker.trackUntilFilled(response.identifier);
    }

    // Handle position state based on exit reason
    const isPartialExit = exitSignal.reason === 'take_profit_1' || exitSignal.reason === 'take_profit_2';

    if (isPartialExit) {
      if (exitSignal.reason === 'take_profit_1') {
        this.positionManager.markTp1(exitSignal.sellVolume);
      } else {
        this.positionManager.markTp2(exitSignal.sellVolume);
      }

      // Check if remaining quantity is negligible
      const remaining = pos.remainingQty - exitSignal.sellVolume;
      if (remaining * currentPrice < 5000) {
        // Too small to trade, close position
        const { pnlKrw } = this.positionManager.close(currentPrice);
        this.capitalManager.releaseKRW(pos.entryPrice * pos.quantity);
        this.capitalManager.recordPnL(pnlKrw);
      }
    } else {
      // Full exit (stop loss, trailing stop, time stop)
      const { pnlKrw } = this.positionManager.close(currentPrice);
      this.capitalManager.releaseKRW(pos.entryPrice * pos.quantity);
      this.capitalManager.recordPnL(pnlKrw);

      if (exitSignal.reason === 'stop_loss') {
        this.signalEvaluator.recordStopLoss();
      }

      // Refresh balance after exit in LIVE mode
      if (!this.config.DRY_RUN) {
        try {
          this.cachedKrwBalance = await getKrwBalance(this.restClient);
        } catch {
          // non-critical
        }
      }
    }
  }

  private async checkEntries(): Promise<void> {
    for (const market of this.config.WATCH_MARKETS) {
      const signal = this.signalEvaluator.evaluate(market, this.cachedKrwBalance);

      if (!signal.pass) continue;

      // Calculate order amount
      const available = this.capitalManager.getAvailable(this.cachedKrwBalance);
      const orderKrw = roundKrw(Math.min(this.config.BASE_KRW_PER_TRADE, available));

      if (orderKrw < 5000) {
        this.logger.debug({ orderKrw }, 'engine.order_too_small');
        continue;
      }

      // Reserve capital before ordering
      this.capitalManager.reserveKRW(orderKrw);

      try {
        const response = await this.orderExecutor.executeBuy(market, orderKrw);

        if (!response) {
          this.capitalManager.releaseKRW(orderKrw);
          continue;
        }

        // Track fill for LIVE mode
        if (!this.config.DRY_RUN) {
          const filled = await this.orderTracker.trackUntilFilled(response.identifier);
          const avgPrice = this.orderTracker.computeAvgFillPrice(filled);
          const executedQty = Number(filled.executed_volume);

          if (executedQty > 0) {
            this.positionManager.openPosition(market, avgPrice, executedQty, response.identifier);
          } else {
            this.capitalManager.releaseKRW(orderKrw);
          }
        }

        // Only enter one position
        break;
      } catch (err) {
        this.capitalManager.releaseKRW(orderKrw);
        this.logger.error({ err, market }, 'engine.buy_failed');
      }
    }
  }
}
