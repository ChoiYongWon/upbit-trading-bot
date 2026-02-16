import type { UpbitRestClient } from './rest-client.js';
import type { AccountBalance, OrderResponse } from '../types.js';

// ─── Raw API response types ─────────────────────────────────────────

interface RawAccount {
  currency: string;
  balance: string;
  locked: string;
  avg_buy_price: string;
  avg_buy_price_modified: boolean;
  unit_currency: string;
}

interface RawMarketInfo {
  market: string;
  korean_name: string;
  english_name: string;
}

// ─── Accounts ────────────────────────────────────────────────────────

export async function getAccounts(client: UpbitRestClient): Promise<AccountBalance[]> {
  const raw = await client.request<RawAccount[]>('GET', '/v1/accounts');
  return raw.map((a) => ({
    currency: a.currency,
    balance: Number(a.balance),
    locked: Number(a.locked),
    avgBuyPrice: Number(a.avg_buy_price),
  }));
}

export async function getKrwBalance(client: UpbitRestClient): Promise<number> {
  const accounts = await getAccounts(client);
  const krw = accounts.find((a) => a.currency === 'KRW');
  return krw ? krw.balance : 0;
}

// ─── Orders ──────────────────────────────────────────────────────────

export async function placeMarketBuy(
  client: UpbitRestClient,
  market: string,
  totalKrw: number,
  identifier: string,
): Promise<OrderResponse> {
  return client.request<OrderResponse>('POST', '/v1/orders', {
    market,
    side: 'bid',
    ord_type: 'price',
    price: String(totalKrw),
    identifier,
  }, 'order');
}

export async function placeMarketSell(
  client: UpbitRestClient,
  market: string,
  volume: number,
  identifier: string,
): Promise<OrderResponse> {
  return client.request<OrderResponse>('POST', '/v1/orders', {
    market,
    side: 'ask',
    ord_type: 'market',
    volume: String(volume),
    identifier,
  }, 'order');
}

export async function getOrder(
  client: UpbitRestClient,
  identifier: string,
): Promise<OrderResponse> {
  return client.request<OrderResponse>('GET', '/v1/order', { identifier });
}

// ─── Markets ─────────────────────────────────────────────────────────

export async function getMarkets(client: UpbitRestClient): Promise<string[]> {
  const raw = await client.publicRequest<RawMarketInfo[]>('/v1/market/all');
  return raw.map((m) => m.market);
}
