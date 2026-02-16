import WebSocket from 'ws';
import { EventEmitter } from 'node:events';
import { v4 as uuidv4 } from 'uuid';
import type { Logger } from 'pino';
import type { AppConfig } from '../types.js';
import { parseWsMessage } from './ws-parser.js';

const WS_URL = 'wss://api.upbit.com/websocket/v1';
const PING_INTERVAL_MS = 30_000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const DEAD_TIMEOUT_MS = 60_000;

export class WsManager extends EventEmitter {
  private readonly config: AppConfig;
  private readonly logger: Logger;
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private deadTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectDelay = 1000;
  private closed = false;

  constructor(config: AppConfig, logger: Logger) {
    super();
    this.config = config;
    this.logger = logger;
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.closed = false;
      this.ws = new WebSocket(WS_URL);

      this.ws.on('open', () => {
        this.logger.info('ws.connected');
        this.reconnectDelay = 1000;
        this.subscribe();
        this.startPing();
        this.resetDeadTimer();
        resolve();
      });

      this.ws.on('message', (data: WebSocket.Data) => {
        this.resetDeadTimer();
        this.handleMessage(data);
      });

      this.ws.on('error', (err) => {
        this.logger.error({ err: err.message }, 'ws.error');
        this.emit('error', err);
      });

      this.ws.on('close', (code, reason) => {
        this.logger.warn({ code, reason: reason.toString() }, 'ws.closed');
        this.cleanup();
        if (!this.closed) {
          this.scheduleReconnect();
        }
      });

      this.ws.on('pong', () => {
        this.resetDeadTimer();
      });

      // Reject if connection fails immediately
      const errorHandler = (err: Error) => {
        reject(err);
      };
      this.ws.once('error', errorHandler);
      this.ws.once('open', () => {
        this.ws?.removeListener('error', errorHandler);
      });
    });
  }

  private subscribe(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const codes = this.config.WATCH_MARKETS;
    // BTC market for BTC filter if not already in watch list
    const allCodes = [...new Set([...codes, this.config.BTC_MARKET])];

    const msg = [
      { ticket: uuidv4() },
      { type: 'ticker', codes: allCodes, isOnlyRealtime: true },
      { type: 'trade', codes: allCodes, isOnlyRealtime: true },
      { type: 'orderbook', codes: allCodes, isOnlyRealtime: true },
      { format: 'DEFAULT' },
    ];

    this.ws.send(JSON.stringify(msg));
    this.logger.info({ codes: allCodes }, 'ws.subscribed');
  }

  private handleMessage(data: WebSocket.Data): void {
    try {
      const str = Buffer.isBuffer(data)
        ? data.toString('utf-8')
        : typeof data === 'string'
          ? data
          : Buffer.from(data as ArrayBuffer).toString('utf-8');

      // Ignore PONG responses
      if (str === 'PONG' || str === '') return;

      const raw = JSON.parse(str);
      const parsed = parseWsMessage(raw);

      if (parsed) {
        this.emit(parsed.type, parsed);
      }
    } catch (err) {
      this.logger.debug({ err }, 'ws.parse_error');
    }
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send('PING');
      }
    }, PING_INTERVAL_MS);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private resetDeadTimer(): void {
    if (this.deadTimer) {
      clearTimeout(this.deadTimer);
    }
    this.deadTimer = setTimeout(() => {
      this.logger.warn('ws.dead_timeout');
      this.ws?.terminate();
    }, DEAD_TIMEOUT_MS);
  }

  private cleanup(): void {
    this.stopPing();
    if (this.deadTimer) {
      clearTimeout(this.deadTimer);
      this.deadTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.logger.info({ delayMs: this.reconnectDelay }, 'ws.reconnecting');
    this.emit('reconnecting');

    setTimeout(async () => {
      try {
        await this.connect();
      } catch (err) {
        this.logger.error({ err }, 'ws.reconnect_failed');
        this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
        this.scheduleReconnect();
      }
    }, this.reconnectDelay);

    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
  }

  close(): void {
    this.closed = true;
    this.cleanup();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.logger.info('ws.shutdown');
  }
}
