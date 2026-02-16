import querystring from 'node:querystring';
import type { Logger } from 'pino';
import type { AppConfig } from '../types.js';
import { createToken, createTokenWithQuery } from './auth.js';
import { sleep } from '../utils/helpers.js';

const BASE_URL = 'https://api.upbit.com';
const MAX_RETRIES = 3;

interface RateBucket {
  name: string;
  maxPerSec: number;
  timestamps: number[];
}

export class UpbitRestClient {
  private readonly config: AppConfig;
  private readonly logger: Logger;
  private readonly buckets: Map<string, RateBucket> = new Map();

  constructor(config: AppConfig, logger: Logger) {
    this.config = config;
    this.logger = logger;

    this.buckets.set('exchange', { name: 'exchange', maxPerSec: 30, timestamps: [] });
    this.buckets.set('order', { name: 'order', maxPerSec: 8, timestamps: [] });
    this.buckets.set('quotation', { name: 'quotation', maxPerSec: 10, timestamps: [] });
  }

  private async acquireSlot(group: string): Promise<void> {
    const bucket = this.buckets.get(group);
    if (!bucket) return;

    const now = Date.now();
    bucket.timestamps = bucket.timestamps.filter((t) => now - t < 1000);

    if (bucket.timestamps.length >= bucket.maxPerSec) {
      const oldest = bucket.timestamps[0]!;
      const waitMs = 1000 - (now - oldest) + 10;
      this.logger.debug({ group, waitMs }, 'rate-limit.throttled');
      await sleep(waitMs);
    }

    bucket.timestamps.push(Date.now());
  }

  private parseRemainingReq(header: string | null): void {
    if (!header) return;
    // Format: "group=order; min=...; sec=7"
    this.logger.trace({ remainingReq: header }, 'rate-limit.header');
  }

  async request<T>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    params?: Record<string, string>,
    rateGroup: string = 'exchange',
  ): Promise<T> {
    await this.acquireSlot(rateGroup);

    let url = `${BASE_URL}${path}`;
    let token: string;

    if (params && Object.keys(params).length > 0) {
      token = createTokenWithQuery(
        this.config.UPBIT_ACCESS_KEY,
        this.config.UPBIT_SECRET_KEY,
        params,
      );
      if (method === 'GET') {
        url += '?' + querystring.stringify(params);
      }
    } else {
      token = createToken(this.config.UPBIT_ACCESS_KEY, this.config.UPBIT_SECRET_KEY);
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const fetchOptions: RequestInit = { method, headers };
      if (method === 'POST' && params) {
        fetchOptions.body = JSON.stringify(params);
      }

      const res = await fetch(url, fetchOptions);

      this.parseRemainingReq(res.headers.get('remaining-req'));

      if (res.status === 418) {
        throw new Error(`Upbit API blocked (418): IP or account banned`);
      }

      if (res.status === 429) {
        const waitMs = (attempt + 1) * 1000;
        this.logger.warn({ attempt, waitMs, path }, 'rate-limit.429');
        if (attempt < MAX_RETRIES) {
          await sleep(waitMs);
          continue;
        }
        throw new Error(`Rate limit exceeded after ${MAX_RETRIES} retries: ${path}`);
      }

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Upbit API error ${res.status} on ${method} ${path}: ${body}`);
      }

      return (await res.json()) as T;
    }

    throw new Error(`Unreachable: request loop exhausted`);
  }

  async publicRequest<T>(path: string, params?: Record<string, string>): Promise<T> {
    await this.acquireSlot('quotation');

    let url = `${BASE_URL}${path}`;
    if (params && Object.keys(params).length > 0) {
      url += '?' + querystring.stringify(params);
    }

    const res = await fetch(url);

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Upbit API error ${res.status} on GET ${path}: ${body}`);
    }

    return (await res.json()) as T;
  }
}
