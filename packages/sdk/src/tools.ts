import { z } from 'zod';
import { PARENT_EVENT_MAP, AudienceRuleSchema, CreativeRevisionSchema, type ServiceEvent } from '@agntia/contracts';
import type { MarketingClient } from './client';

/**
 * Tools expuestas al modelo (MKT-C35). Tenant, actor y scopes NO forman parte
 * del input: los pone el servidor desde el principal verificado. No existen
 * tools de envío, aprobación, export total, cambio de presupuesto, subida de
 * audiencia ni administración.
 */
const NoTenant = z.object({}).strict();

export interface ToolInvocationContext {
  /** Stable key supplied by the governed runtime, never by model input. */
  idempotencyKey: string;
  signal?: AbortSignal;
}

function claimKey(context?: ToolInvocationContext): string {
  context?.signal?.throwIfAborted();
  if (!context?.idempotencyKey.trim()) throw new Error('runtime_claim_required');
  return context.idempotencyKey;
}

export interface ToolDefinition {
  name: string;
  description: string;
  input: z.ZodTypeAny;
  invoke: (client: MarketingClient, input: unknown, context?: ToolInvocationContext) => Promise<unknown>;
}

export const TOOLS: ToolDefinition[] = [
  {
    name: 'marketing_brief_read',
    description: 'Lee un brief por id.',
    input: z.object({ briefId: z.string().min(1) }).strict(),
    invoke: async (client, input, context) => {
      const { briefId } = input as { briefId: string };
      const res = await client.call({ capability: 'marketing.brief.read', method: 'GET', path: '/v1/marketing/briefs', signal:context?.signal });
      const briefs = res.body as Array<{ id: string }>;
      return briefs.find((b) => b.id === briefId) ?? null;
    },
  },
  {
    name: 'marketing_campaign_status',
    description: 'Estado y version de una campaña.',
    input: z.object({ campaignId: z.string().min(1) }).strict(),
    invoke: async (client, input, context) => {
      const { campaignId } = z.object({campaignId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)}).strict().parse(input);
      return (await client.call({ capability: 'marketing.campaign.preview', method: 'GET', path: `/v1/marketing/campaigns/${campaignId}`, signal:context?.signal })).body;
    },
  },
  {
    name: 'marketing_audience_preview',
    description: 'Cuenta elegibles para una regla, sin exportar la lista.',
    input: z.object({ rule: AudienceRuleSchema }).strict(),
    invoke: async (client, input, context) => {
      const key = claimKey(context);
      const { rule } = z.object({rule:AudienceRuleSchema}).strict().parse(input);
      const response = (
        await client.call({
          capability: 'marketing.audience.preview',
          method: 'POST',
          path: '/v1/marketing/audiences/previews',
          body: rule,
          idempotencyKey: key,
          signal: context?.signal,
        })
      ).body;
      const envelope=z.object({status:z.literal('ok'),operationId:z.string().min(1),payload:z.object({eligibleCount:z.number().int().nonnegative(),excludedCount:z.number().int().nonnegative(),ruleHash:z.string().min(1)})}).parse(response);
      return envelope;
    },
  },
  {
    name: 'marketing_creative_propose',
    description: 'Propone una revisión de creatividad; no envía.',
    input: z.object({ creativeId: z.string().min(1).max(128).optional(), revision: CreativeRevisionSchema }).strict(),
    invoke: async (client, input, context) => {
      const key=claimKey(context);
      return (
        await client.call({
          capability: 'marketing.creative.write',
          method: 'POST',
          path: '/v1/marketing/creatives',
          body: z.object({creativeId:z.string().min(1).max(128).optional(),revision:CreativeRevisionSchema}).strict().parse(input),
          idempotencyKey: key,
          signal: context?.signal,
        })
      ).body;
    },
  },
  {
    name: 'marketing_metrics_read',
    description: 'Lee observaciones por métrica.',
    input: z.object({ metric: z.string().min(1).max(80) }).strict(),
    invoke: async (client, input, context) => {
      const { metric } = input as { metric: string };
      return (await client.call({ capability: 'marketing.observation.read', method: 'GET', path: `/v1/marketing/observations?metric=${encodeURIComponent(metric)}`, signal:context?.signal })).body;
    },
  },
  {
    name: 'marketing_measurement_explain',
    description: 'Explica el tipo de claim y sus límites.',
    input: NoTenant,
    invoke: async () =>
      'descriptive ≠ attributed ≠ experimental ≠ model_estimate. Solo experimental con asignación permite lenguaje causal; attributed no es incrementalidad.',
  },
  {
    name: 'marketing_report_read',
    description: 'Lee un snapshot de reporte.',
    input: z.object({ reportId: z.string().min(1) }).strict(),
    invoke: async (client, input, context) => {
      const { reportId } = z.object({reportId:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)}).strict().parse(input);
      return (await client.call({ capability: 'marketing.report.read', method: 'GET', path: `/v1/marketing/reports/${reportId}`, signal:context?.signal })).body;
    },
  },
  {
    name: 'marketing_integration_health',
    description: 'Salud semántica de integraciones.',
    input: NoTenant,
    invoke: async (client) => (await client.call({ capability: 'marketing.context.read', method: 'GET', path: '/v1/marketing/health' })).body,
  },
];

export function findTool(name: string): ToolDefinition | undefined {
  return TOOLS.find((t) => t.name === name);
}

export interface ParentEventEnvelope {
  type: string;
  schemaVersion: '1.0';
  owner: string;
  emittedAt: string;
  source: 'agntia-marketing';
  payload: { localId: string; localKind: string };
}

/**
 * Bridge al padre (MKT-C35): sólo tipos nativos mapeados, envelope v1.0 y sin
 * PII. Un evento sin equivalente devuelve null en vez de inventar un tipo.
 */
export function toParentEvent(event: ServiceEvent, meta: { owner: string; emittedAt: string }): ParentEventEnvelope | null {
  const mapped = PARENT_EVENT_MAP[event.type];
  if (!mapped) return null;
  const first = event.payloadRefs[0];
  if (!first) return null;
  return {
    type: mapped.type,
    schemaVersion: '1.0',
    owner: meta.owner,
    emittedAt: meta.emittedAt,
    source: 'agntia-marketing',
    payload: { localId: first.id, localKind: first.kind },
  };
}
