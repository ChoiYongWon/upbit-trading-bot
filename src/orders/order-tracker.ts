import type { Logger } from 'pino';
import type { OrderResponse } from '../types.js';
import type { UpbitRestClient } from '../api/rest-client.js';
import { getOrder } from '../api/endpoints.js';
import { sleep } from '../utils/helpers.js';

const POLL_INTERVAL_MS = 500;
const DEFAULT_TIMEOUT_MS = 30_000;

export class OrderTracker {
  private readonly restClient: UpbitRestClient;
  private readonly logger: Logger;

  constructor(restClient: UpbitRestClient, logger: Logger) {
    this.restClient = restClient;
    this.logger = logger;
  }

  async trackUntilFilled(
    identifier: string,
    timeoutMs: number = DEFAULT_TIMEOUT_MS,
  ): Promise<OrderResponse> {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const order = await getOrder(this.restClient, identifier);

      if (order.state === 'done') {
        this.logger.info(
          {
            identifier,
            executedVolume: order.executed_volume,
            paidFee: order.paid_fee,
          },
          'order.fill_confirmed',
        );
        return order;
      }

      if (order.state === 'cancel') {
        this.logger.warn({ identifier }, 'order.cancelled');
        return order;
      }

      await sleep(POLL_INTERVAL_MS);
    }

    this.logger.error({ identifier, timeoutMs }, 'order.track_timeout');
    throw new Error(`Order tracking timed out for ${identifier}`);
  }

  /**
   * Compute average fill price from an order response.
   * For market buy: total_spent / executed_volume
   * For market sell: executed proceeds / executed_volume
   */
  computeAvgFillPrice(order: OrderResponse): number {
    const executedVolume = Number(order.executed_volume);
    if (executedVolume === 0) return 0;

    if (order.side === 'bid') {
      // Market buy: price field is total KRW spent, volume is quantity received
      const totalSpent = Number(order.price);
      const fee = Number(order.paid_fee);
      return (totalSpent - fee) / executedVolume;
    }

    // Market sell: price field from individual trades would be needed,
    // but for market orders, we use the locked/price field
    const price = Number(order.price);
    return price > 0 ? price : 0;
  }
}
