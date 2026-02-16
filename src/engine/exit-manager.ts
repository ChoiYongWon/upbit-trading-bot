import type { Logger } from 'pino';
import type { AppConfig, Position, ExitSignal } from '../types.js';
import { roundVolume } from '../utils/helpers.js';

export class ExitManager {
  private readonly config: AppConfig;
  private readonly logger: Logger;

  constructor(config: AppConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;
  }

  evaluate(position: Position, currentPrice: number): ExitSignal | null {
    const { entryPrice, quantity, remainingQty } = position;
    const now = Date.now();

    // 1. Stop loss
    const stopPrice = entryPrice * (1 - this.config.STOP_LOSS_PCT);
    if (currentPrice <= stopPrice) {
      this.logger.warn(
        { currentPrice, stopPrice, entryPrice },
        'exit.stop_loss',
      );
      return {
        reason: 'stop_loss',
        market: position.market,
        sellVolume: remainingQty,
        currentPrice,
      };
    }

    // 2. TP1 (partial)
    if (!position.tp1Hit) {
      const tp1Price = entryPrice * (1 + this.config.TP1_PCT);
      if (currentPrice >= tp1Price) {
        const sellQty = roundVolume(quantity * this.config.TP1_QTY, 8);
        this.logger.info(
          { currentPrice, tp1Price, sellQty },
          'exit.take_profit_1',
        );
        return {
          reason: 'take_profit_1',
          market: position.market,
          sellVolume: sellQty,
          currentPrice,
        };
      }
    }

    // 3. TP2 (partial)
    if (position.tp1Hit && !position.tp2Hit) {
      const tp2Price = entryPrice * (1 + this.config.TP2_PCT);
      if (currentPrice >= tp2Price) {
        const sellQty = roundVolume(quantity * this.config.TP2_QTY, 8);
        this.logger.info(
          { currentPrice, tp2Price, sellQty },
          'exit.take_profit_2',
        );
        return {
          reason: 'take_profit_2',
          market: position.market,
          sellVolume: sellQty,
          currentPrice,
        };
      }
    }

    // 4. Trailing stop (only after price has moved above entry)
    if (position.highWaterMark > entryPrice) {
      const trailPrice = position.highWaterMark * (1 - this.config.TRAIL_PCT);
      if (currentPrice <= trailPrice) {
        this.logger.info(
          { currentPrice, trailPrice, highWaterMark: position.highWaterMark },
          'exit.trailing_stop',
        );
        return {
          reason: 'trailing_stop',
          market: position.market,
          sellVolume: remainingQty,
          currentPrice,
        };
      }
    }

    // 5. Time stop
    const elapsedSec = (now - position.entryTime) / 1000;
    if (elapsedSec >= this.config.TIME_STOP_SEC) {
      const currentPnlPct = (currentPrice - entryPrice) / entryPrice;
      if (currentPnlPct < this.config.MIN_PROFIT_PCT) {
        this.logger.info(
          { elapsedSec, currentPnlPct, minRequired: this.config.MIN_PROFIT_PCT },
          'exit.time_stop',
        );
        return {
          reason: 'time_stop',
          market: position.market,
          sellVolume: remainingQty,
          currentPrice,
        };
      }
    }

    return null;
  }
}
