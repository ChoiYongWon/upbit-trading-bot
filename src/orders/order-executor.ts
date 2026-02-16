import type { Logger } from 'pino';
import type { AppConfig, OrderResponse, ExitReason } from '../types.js';
import type { UpbitRestClient } from '../api/rest-client.js';
import type { PositionManager } from '../engine/position-manager.js';
import type { CapitalManager } from '../capital/capital-manager.js';
import type { MarketDataStore } from '../engine/market-data-store.js';
import { placeMarketBuy, placeMarketSell } from '../api/endpoints.js';
import { generateOrderId, roundKrw, roundVolume } from '../utils/helpers.js';

export class OrderExecutor {
  private readonly config: AppConfig;
  private readonly restClient: UpbitRestClient;
  private readonly positionManager: PositionManager;
  private readonly capitalManager: CapitalManager;
  private readonly store: MarketDataStore;
  private readonly logger: Logger;

  constructor(
    config: AppConfig,
    restClient: UpbitRestClient,
    positionManager: PositionManager,
    capitalManager: CapitalManager,
    store: MarketDataStore,
    logger: Logger,
  ) {
    this.config = config;
    this.restClient = restClient;
    this.positionManager = positionManager;
    this.capitalManager = capitalManager;
    this.store = store;
    this.logger = logger;
  }

  async executeBuy(market: string, amountKrw: number): Promise<OrderResponse | null> {
    if (this.positionManager.hasPosition()) {
      this.logger.error('order.buy_rejected: position already exists');
      return null;
    }

    const identifier = generateOrderId(market, 'bid');
    const orderKrw = roundKrw(amountKrw);

    this.logger.info(
      { market, orderKrw, identifier, mode: this.config.DRY_RUN ? 'DRY_RUN' : 'LIVE' },
      'order.buy_placing',
    );

    if (this.config.DRY_RUN) {
      return this.simulateBuy(market, orderKrw, identifier);
    }

    const response = await placeMarketBuy(this.restClient, market, orderKrw, identifier);
    this.logger.info(
      { uuid: response.uuid, identifier, state: response.state },
      'order.buy_placed',
    );
    return response;
  }

  async executeSell(
    market: string,
    volume: number,
    reason: ExitReason,
  ): Promise<OrderResponse | null> {
    const identifier = generateOrderId(market, 'ask');
    const sellVolume = roundVolume(volume, 8);

    this.logger.info(
      { market, sellVolume, reason, identifier, mode: this.config.DRY_RUN ? 'DRY_RUN' : 'LIVE' },
      'order.sell_placing',
    );

    if (this.config.DRY_RUN) {
      return this.simulateSell(market, sellVolume, identifier);
    }

    const response = await placeMarketSell(this.restClient, market, sellVolume, identifier);
    this.logger.info(
      { uuid: response.uuid, identifier, state: response.state },
      'order.sell_placed',
    );
    return response;
  }

  private simulateBuy(market: string, totalKrw: number, identifier: string): OrderResponse {
    const orderbook = this.store.getOrderbook(market);
    const fillPrice = orderbook?.units[0]?.askPrice ?? 0;

    if (fillPrice === 0) {
      throw new Error(`DRY_RUN: no orderbook data for ${market}`);
    }

    // Upbit charges 0.05% fee on market buy
    const fee = totalKrw * 0.0005;
    const effectiveKrw = totalKrw - fee;
    const quantity = effectiveKrw / fillPrice;

    this.positionManager.openPosition(market, fillPrice, quantity, identifier);

    this.logger.info(
      { market, fillPrice, quantity, fee, identifier },
      'order.dry_run_buy_filled',
    );

    return {
      uuid: `dryrun-${identifier}`,
      identifier,
      side: 'bid',
      ord_type: 'price',
      state: 'done',
      market,
      volume: String(quantity),
      remaining_volume: '0',
      executed_volume: String(quantity),
      price: String(totalKrw),
      locked: '0',
      paid_fee: String(fee),
      trades_count: 1,
      created_at: new Date().toISOString(),
    };
  }

  private simulateSell(market: string, volume: number, identifier: string): OrderResponse {
    const orderbook = this.store.getOrderbook(market);
    const fillPrice = orderbook?.units[0]?.bidPrice ?? 0;

    if (fillPrice === 0) {
      throw new Error(`DRY_RUN: no orderbook data for ${market}`);
    }

    const proceeds = volume * fillPrice;
    const fee = proceeds * 0.0005;

    this.logger.info(
      { market, fillPrice, volume, proceeds, fee, identifier },
      'order.dry_run_sell_filled',
    );

    return {
      uuid: `dryrun-${identifier}`,
      identifier,
      side: 'ask',
      ord_type: 'market',
      state: 'done',
      market,
      volume: String(volume),
      remaining_volume: '0',
      executed_volume: String(volume),
      price: String(fillPrice),
      locked: '0',
      paid_fee: String(fee),
      trades_count: 1,
      created_at: new Date().toISOString(),
    };
  }
}
