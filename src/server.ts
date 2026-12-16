import 'dotenv/config';
import { createApp } from './app.js';
import { createSearchProviderFromEnv } from './providers/searchProvider.js';
import { GoogleSearchProvider } from './types.js';

const DEFAULT_PORT = 3000;
const SHUTDOWN_TIMEOUT_MS = 10_000;

function parsePort(rawPort: string | undefined): number {
  if (!rawPort?.trim()) return DEFAULT_PORT;
  const parsed = Number(rawPort);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : DEFAULT_PORT;
}

const port = parsePort(process.env.PORT);

let startupProvider: GoogleSearchProvider | null = null;
let startupConfigError: unknown = null;

try {
  startupProvider = createSearchProviderFromEnv();
} catch (error) {
  startupConfigError = error;
}

const app = createApp(() => {
  if (startupProvider) {
    return startupProvider;
  }
  throw startupConfigError;
});

const server = app.listen(port, () => {
  if (startupProvider) {
    console.log(`Server is running at http://localhost:${port} (provider: ${startupProvider.name})`);
  } else {
    const msg = startupConfigError instanceof Error ? startupConfigError.message : String(startupConfigError);
    console.warn(`Server is running at http://localhost:${port}, but API configuration is missing: ${msg}`);
  }
});

let isShuttingDown = false;

function shutdown(signal: string): void {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`Received ${signal}, shutting down server...`);
  const forceExitTimer = setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref();

  server.close(() => {
    clearTimeout(forceExitTimer);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
