export interface OrganicResult {
  position: number;
  title: string;
  url: string;
  displayUrl: string;
  snippet: string;
}

export interface SearchResponse {
  query: string;
  fetchedAt: string;
  totalResults: number;
  results: OrganicResult[];
}

export type ExportFormat = 'json' | 'csv';

export interface GoogleSearchProvider {
  readonly name: string;
  searchOrganic(query: string): Promise<OrganicResult[]>;
}

export class AppError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400);
  }
}

export class GoogleBlockedError extends AppError {
  constructor(message: string) {
    super(message, 429);
  }
}

export class UpstreamFetchError extends AppError {
  constructor(message: string) {
    super(message, 502);
  }
}

export class ConfigurationError extends AppError {
  constructor(message: string) {
    super(message, 503);
  }
}
