import type { Logger } from 'pino';
import type { Position } from '../types.js';

export class PositionManager {
  private position: Position | null = null;
  private readonly logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  getPosition(): Position | null {
    return this.position;
  }

  hasPosition(): boolean {
    return this.position !== null;
  }

  openPosition(
    market: string,
    entryPrice: number,
    quantity: number,
    orderId: string,
  ): void {
    if (this.position !== null) {
      throw new Error(
        `Cannot open position: already holding ${this.position.market} (strict 1-position limit)`,
      );
    }

    this.position = {
      market,
      entryPrice,
      quantity,
      remainingQty: quantity,
      entryTime: Date.now(),
      entryOrderId: orderId,
      highWaterMark: entryPrice,
      tp1Hit: false,
      tp2Hit: false,
      status: 'open',
    };

    this.logger.info(
      { market, entryPrice, quantity, orderId },
      'position.opened',
    );
  }

  updateHighWaterMark(price: number): void {
    if (!this.position) return;
    if (price > this.position.highWaterMark) {
      this.position.highWaterMark = price;
    }
  }

  markTp1(soldQty: number): void {
    if (!this.position) return;
    this.position.tp1Hit = true;
    this.position.remainingQty -= soldQty;
    this.logger.info(
      { soldQty, remainingQty: this.position.remainingQty },
      'position.tp1_hit',
    );
  }

  markTp2(soldQty: number): void {
    if (!this.position) return;
    this.position.tp2Hit = true;
    this.position.remainingQty -= soldQty;
    this.logger.info(
      { soldQty, remainingQty: this.position.remainingQty },
      'position.tp2_hit',
    );
  }

  close(exitPrice: number): { pnlKrw: number; pnlPct: number } {
    if (!this.position) {
      throw new Error('Cannot close: no open position');
    }

    const { entryPrice, quantity } = this.position;
    const pnlKrw = (exitPrice - entryPrice) * quantity;
    const pnlPct = (exitPrice - entryPrice) / entryPrice;

    this.logger.info(
      {
        market: this.position.market,
        entryPrice,
        exitPrice,
        quantity,
        pnlKrw,
        pnlPct: (pnlPct * 100).toFixed(3) + '%',
        holdTimeMs: Date.now() - this.position.entryTime,
      },
      'position.closed',
    );

    this.position = null;
    return { pnlKrw, pnlPct };
  }

  /**
   * Force clear position state (for partial sells that close out the remaining).
   * Returns PnL based on given exit price.
   */
  forceClose(exitPrice: number): { pnlKrw: number; pnlPct: number } {
    return this.close(exitPrice);
  }
}
