import { createJobRunner } from './runner.js';

const runner = createJobRunner();
runner.start();

const shutdown = async (signal: string): Promise<void> => {
  await runner.stop();
  console.log(`Worker stopped after ${signal}`);
};

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
