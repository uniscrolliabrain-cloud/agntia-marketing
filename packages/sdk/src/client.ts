import { MarketingError, type Capability } from '@agntia/contracts';

/**
 * Cliente HTTP del SDK (MKT-C35). Allowlist de rutas: no acepta una URL
 * arbitraria, ni un método libre, ni tenant/actor en el cuerpo. Esa autoridad
 * vive en el servidor.
 */
export interface ClientOptions {
  baseUrl: string;
  token: string;
  correlationId?: string;
  fetchImpl?: typeof fetch;
}

export interface CallOptions {
  capability: Capability;
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface CallResult<T = unknown> {
  status: number;
  body: T;
}

const ALLOWED_PATH = /^\/v1\/marketing\/[a-z0-9\-/:]+$/i;
// Opaque campaign/report IDs emitted by the service may contain underscores.
// Admit that spelling only on these two exact resource routes and read scopes.
const OPAQUE_READ_PATHS = {
  'marketing.campaign.preview': /^\/v1\/marketing\/campaigns\/[A-Za-z0-9_-]{1,128}$/,
  'marketing.report.read': /^\/v1\/marketing\/reports\/[A-Za-z0-9_-]{1,128}$/,
} as const;

export class MarketingClient {
  constructor(private readonly options: ClientOptions) {
    if (!/^https?:\/\//.test(options.baseUrl)) throw new Error('baseUrl_invalid');
    if (!options.token) throw new Error('token_required');
  }

  async call<T = unknown>(opts: CallOptions): Promise<CallResult<T>> {
    opts.signal?.throwIfAborted();
    const [path,query,...extra] = opts.path.split('?');
    const exactReadPath = opts.method === 'GET' && query === undefined &&
      (opts.capability === 'marketing.campaign.preview' || opts.capability === 'marketing.report.read') &&
      !!path && OPAQUE_READ_PATHS[opts.capability].test(path);
    if (!path || (!ALLOWED_PATH.test(path) && !exactReadPath) || extra.length || path.split('/').some(part=>part==='.'||part==='..'))
      throw new Error('path_not_allowlisted');
    if (query !== undefined) {
      const params = new URLSearchParams(query);
      const entries: [string, string][] = [];
      params.forEach((value, key) => entries.push([key, value]));
      if (opts.method !== 'GET' || opts.capability !== 'marketing.observation.read' ||
          path !== '/v1/marketing/observations' || entries.length !== 1 ||
          entries[0]?.[0] !== 'metric' || !entries[0][1].trim() || entries[0][1].length > 80)
        throw new Error('query_not_allowlisted');
    }
    if (opts.method === 'POST' && !opts.idempotencyKey) throw new Error('idempotency_key_required');
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.options.token}`,
      'content-type': 'application/json',
    };
    if (opts.idempotencyKey) headers['idempotency-key'] = opts.idempotencyKey;
    const correlationId = this.options.correlationId ?? `sdk_${crypto.randomUUID().slice(0, 12)}`;
    headers['x-correlation-id'] = correlationId;

    const response = await fetchImpl(`${this.options.baseUrl}${opts.path}`, {
      method: opts.method,
      redirect: 'error',
      signal: opts.signal,
      headers,
      body: opts.method === 'POST' ? JSON.stringify(opts.body ?? {}) : undefined,
    });
    const body = (await response.json()) as T & { error?: { code?: string; detail?: string } };
    if (!response.ok) {
      const error = body.error ?? {};
      throw new MarketingError((error.code as never) ?? 'UNAVAILABLE', error.detail);
    }
    return { status: response.status, body };
  }
}
