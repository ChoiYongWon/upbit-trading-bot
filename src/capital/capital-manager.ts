import fs from 'node:fs';
import path from 'node:path';
import type { Logger } from 'pino';
import type { AppConfig, CapState } from '../types.js';

export class CapitalManager {
  private strategyCapKRW: number;
  private readonly capMinKRW: number;
  private reservedKRW = 0;
  private cumulativePnL = 0;
  private readonly persistPath: string;
  private readonly logger: Logger;

  constructor(config: AppConfig, logger: Logger) {
    this.strategyCapKRW = config.CAPITAL_CAP_KRW;
    this.capMinKRW = config.CAPITAL_MIN_KRW;
    this.persistPath = config.CAPITAL_PERSIST_PATH;
    this.logger = logger;
    this.loadFromFile();
  }

  private loadFromFile(): void {
    try {
      if (fs.existsSync(this.persistPath)) {
        const raw = fs.readFileSync(this.persistPath, 'utf-8');
        const state: CapState = JSON.parse(raw);
        this.strategyCapKRW = state.strategyCapKRW;
        this.cumulativePnL = state.cumulativePnL;
        this.logger.info(
          { cap: this.strategyCapKRW, pnl: this.cumulativePnL },
          'capital.loaded_from_file',
        );
      }
    } catch (err) {
      this.logger.warn({ err }, 'capital.load_failed_using_default');
    }
  }

  private saveToFile(): void {
    try {
      const dir = path.dirname(this.persistPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const state: CapState = {
        strategyCapKRW: this.strategyCapKRW,
        cumulativePnL: this.cumulativePnL,
        lastUpdated: new Date().toISOString(),
      };
      fs.writeFileSync(this.persistPath, JSON.stringify(state, null, 2), 'utf-8');
    } catch (err) {
      this.logger.error({ err }, 'capital.save_failed');
    }
  }

  getCap(): number {
    return this.strategyCapKRW;
  }

  getReserved(): number {
    return this.reservedKRW;
  }

  getCumulativePnL(): number {
    return this.cumulativePnL;
  }

  getAvailable(realKrwBalance: number): number {
    const usable = Math.min(realKrwBalance, this.strategyCapKRW);
    return Math.max(0, usable - this.reservedKRW);
  }

  reserveKRW(amount: number): void {
    this.reservedKRW += amount;
    this.logger.info(
      { reserved: amount, totalReserved: this.reservedKRW },
      'capital.reserved',
    );
  }

  releaseKRW(amount: number): void {
    this.reservedKRW = Math.max(0, this.reservedKRW - amount);
    this.logger.info(
      { released: amount, totalReserved: this.reservedKRW },
      'capital.released',
    );
  }

  recordPnL(pnl: number): void {
    this.cumulativePnL += pnl;
    this.strategyCapKRW += pnl;

    // Apply floor
    if (this.strategyCapKRW < this.capMinKRW) {
      this.strategyCapKRW = this.capMinKRW;
    }

    this.logger.info(
      { pnl, cumulativePnL: this.cumulativePnL, newCap: this.strategyCapKRW },
      'capital.pnl_recorded',
    );

    this.saveToFile();
  }
}
