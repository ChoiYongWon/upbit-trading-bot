import { v4 as uuidv4 } from 'uuid';

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function roundKrw(value: number): number {
  return Math.round(value);
}

export function roundVolume(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.floor(value * factor) / factor;
}

export function basisPoints(ask: number, bid: number): number {
  if (bid === 0) return Infinity;
  return ((ask - bid) / bid) * 10_000;
}

export function pctChange(from: number, to: number): number {
  if (from === 0) return 0;
  return (to - from) / from;
}

export function generateOrderId(market: string, side: 'bid' | 'ask'): string {
  const ts = Date.now();
  const short = uuidv4().slice(0, 8);
  return `${market}-${side}-${ts}-${short}`;
}
