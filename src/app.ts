import path from 'node:path';
import express, { Express, NextFunction, Request, Response } from 'express';
import {
  buildDownloadFilename,
  formatSearchResponse,
  getExportContentType,
} from './formatter/exportFormatter.js';
import {
  AppError,
  ExportFormat,
  GoogleSearchProvider,
  SearchResponse,
} from './types.js';
import {
  parseDownloadFlag,
  parseExportPayload,
  parseFormatParam,
  parseQueryParam,
} from './validation.js';

export type ProviderResolver = GoogleSearchProvider | (() => GoogleSearchProvider);

interface BodyParserError extends Error {
  type?: string;
  status?: number;
}

function resolveProvider(providerOrResolver: ProviderResolver): GoogleSearchProvider {
  return typeof providerOrResolver === 'function' ? providerOrResolver() : providerOrResolver;
}

function sendFormattedResponse(
  res: Response,
  payload: SearchResponse,
  format: ExportFormat,
  asAttachment: boolean,
): void {
  const body = formatSearchResponse(payload, format);
  res.setHeader('Content-Type', getExportContentType(format));

  if (asAttachment) {
    const filename = buildDownloadFilename(payload.query, format);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  }

  res.status(200).send(body);
}

function isBodyParserError(error: unknown): error is BodyParserError {
  return error instanceof Error && typeof (error as BodyParserError).type === 'string';
}

function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }

  if (isBodyParserError(error)) {
    if (error.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    if (error.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload is too large.' });
      return;
    }
  }

  const message = error instanceof Error ? error.message : 'Internal server error.';
  res.status(500).json({ error: message });
}

export function createApp(
  providerOrResolver: ProviderResolver,
  publicDir: string = path.resolve(process.cwd(), 'public'),
): Express {
  const app = express();

  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(publicDir));

  app.get('/health', (_req, res) => {
    let providerName: string | null = null;
    try {
      providerName = resolveProvider(providerOrResolver).name;
    } catch {
      providerName = null;
    }
    res.status(200).json({ status: 'ok', provider: providerName });
  });

  app.get('/api/search', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const query = parseQueryParam(req.query.q);
      const format = parseFormatParam(req.query.format);
      const asAttachment = parseDownloadFlag(req.query.download);

      const provider = resolveProvider(providerOrResolver);
      const results = await provider.searchOrganic(query);

      const responsePayload: SearchResponse = {
        query,
        fetchedAt: new Date().toISOString(),
        totalResults: results.length,
        results,
      };

      sendFormattedResponse(res, responsePayload, format, asAttachment);
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/export', (req: Request, res: Response, next: NextFunction) => {
    try {
      const { format, payload } = parseExportPayload(req.body);
      sendFormattedResponse(res, payload, format, true);
    } catch (error) {
      next(error);
    }
  });

  app.use(errorHandler);

  return app;
}
