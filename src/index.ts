import { loadConfig } from './config.js';
import { createLogger } from './utils/logger.js';
import { UpbitRestClient } from './api/rest-client.js';
import { TradingEngine } from './engine/trading-engine.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const logger = createLogger(config);

  logger.info(
    {
      mode: config.DRY_RUN ? 'DRY_RUN' : 'LIVE',
      markets: config.WATCH_MARKETS,
      capitalCap: config.CAPITAL_CAP_KRW,
      basePerTrade: config.BASE_KRW_PER_TRADE,
    },
    'bot.starting',
  );

  const restClient = new UpbitRestClient(config, logger);
  const engine = new TradingEngine(config, logger, restClient);

  // Graceful shutdown
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'bot.shutdown_signal');
    await engine.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  await engine.start();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
