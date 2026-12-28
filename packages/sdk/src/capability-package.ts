import { z } from 'zod';
import { findTool } from './tools';
import type { MarketingClient } from './client';
import { ID } from '@agntia/contracts';
import { parseAuthorizedSnapshot } from './authorized-snapshot';
import { segmentAuthorizedSnapshot } from './segmentation';

/** The host resolves an immutable snapshot for this exact actor and revision.
 * A model can supply references, never contact rows or permission facts. */
export const SegmentAudienceInput = z.object({
  snapshotRef: ID, criteriaRef: ID, revision: ID,
}).strict();
export type SegmentAudienceInput = z.infer<typeof SegmentAudienceInput>;
export interface MarketingExecutionContext {
  tenantId: string; actorId: string; idempotencyKey: string; signal: AbortSignal;
}
export interface AuthorizedSnapshotReader {
  resolveAuthorizedSnapshot(request: Readonly<SegmentAudienceInput & MarketingExecutionContext>): Promise<unknown>;
}
export const marketingSegmentContract = {
  id:'marketing_segment_audience',version:'1.0.0',name:'Segmentar audiencia autorizada',
  description:'Evalúa criterios, consentimiento y supresión de un snapshot autorizado por el padre. Devuelve únicamente métricas agregadas y referencias de revisión; no activa campañas ni exporta contactos.',
  kind:'tool' as const,
  inputs:{schema:{type:'object',properties:{snapshotRef:{type:'string',minLength:1,maxLength:128},criteriaRef:{type:'string',minLength:1,maxLength:128},revision:{type:'string',minLength:1,maxLength:128}},required:['snapshotRef','criteriaRef','revision'],additionalProperties:false}},
  outputs:{schema:{type:'object',properties:{version:{type:'string'},snapshotRef:{type:'string'},criteriaRef:{type:'string'},revision:{type:'string'},metrics:{type:'object'}},required:['version','snapshotRef','criteriaRef','revision','metrics'],additionalProperties:false}},
  preconditions:['Snapshot y criterio inmutables resueltos por host con tenant, actor, finalidad y revisión vigentes.','Consentimiento explícito por finalidad y supresión comprobada en la proyección; no autoriza envío.'],
  sideEffects:[{kind:'read' as const,target:'authorized-audience-snapshot',reversible:true}],
  permissions:['marketing.audience.preview'],risk:'medium' as const,cost:{},idempotency:'idempotent' as const,
  retryable:false,compensatable:false,requiresApproval:false,tags:['marketing','audience','segmentation'],
};
/** Host resolves actor-bound, resource-authorized client per call. */
export interface MarketingReadHost {
  resolveClient(request: Readonly<MarketingExecutionContext & {capabilityId:string;input:unknown}>):Promise<MarketingClient>;
}
const readDefinitions = [
  {id:'marketing_campaign_status',name:'Estado de campaña',permission:'marketing.campaign.preview',field:'campaignId',output:z.object({id:ID,version:z.number().int().nonnegative(),state:z.enum(['draft','previewed','approved','queued','sending','sent','failed','unknown','paused','cancelled','reconciled'])})},
  {id:'marketing_report_read',name:'Resumen de reporte',permission:'marketing.report.read',field:'reportId',output:z.object({id:ID,hash:z.string().min(1),generatedAt:z.string(),expiresAt:z.string(),stale:z.boolean(),metrics:z.array(z.object({name:z.string(),kind:z.string(),value:z.number().nullable(),coverage:z.number(),freshnessMinutes:z.number().nullable()})).max(500)})},
  {id:'marketing_brief_read',name:'Estado de brief',permission:'marketing.brief.read',field:'briefId',output:z.object({id:ID,version:z.number().int().nonnegative(),status:z.enum(['draft','accepted'])})},
] as const;
const outputProperties = {
  marketing_campaign_status:{id:{type:'string'},version:{type:'integer',minimum:0},state:{type:'string',enum:['draft','previewed','approved','queued','sending','sent','failed','unknown','paused','cancelled','reconciled']}},
  marketing_report_read:{id:{type:'string'},hash:{type:'string'},generatedAt:{type:'string'},expiresAt:{type:'string'},stale:{type:'boolean'},metrics:{type:'array',maxItems:500,items:{type:'object',properties:{name:{type:'string'},kind:{type:'string'},value:{type:['number','null']},coverage:{type:'number'},freshnessMinutes:{type:['number','null']}},required:['name','kind','value','coverage','freshnessMinutes'],additionalProperties:false}}},
  marketing_brief_read:{id:{type:'string'},version:{type:'integer',minimum:0},status:{type:'string',enum:['draft','accepted']}},
};
const readContracts=readDefinitions.map(d=>({
  id:d.id,version:'1.0.0',name:d.name,description:'Lectura de resumen autorizado; sin datos privados ni efectos.',
  kind:'tool' as const,inputs:{schema:{type:'object',properties:{[d.field]:{type:'string',minLength:1,maxLength:128,pattern:'^[A-Za-z0-9_-]+$'}},required:[d.field],additionalProperties:false}},
  outputs:{schema:{type:'object',properties:outputProperties[d.id],required:Object.keys(outputProperties[d.id]),additionalProperties:false}},
  preconditions:['Host resuelve cliente delegado vigente para actor, tenant, operación y recurso exactos.'],
  sideEffects:[{kind:'read' as const,target:d.id,reversible:true}],permissions:[d.permission],risk:'medium' as const,
  cost:{},idempotency:'idempotent' as const,retryable:false,compensatable:false,requiresApproval:false,tags:['marketing','read'],
}));
export const marketingManifest = {
  packageName:'@agntia/marketing-sdk',version:'0.1.0',contractVersion:1 as const,
  origin:'agntia-marketing',capabilities:[marketingSegmentContract,...readContracts],
};

/** Factory is a composition boundary, not a grant. No global mutable reader.
 * C8 loader must pin the final artifact and the host must authorize the read. */
export function createMarketingCapabilityPackage(reader: AuthorizedSnapshotReader, host?: MarketingReadHost) {
  if(typeof reader?.resolveAuthorizedSnapshot!=='function')throw Error('MARKETING_SNAPSHOT_READER_REQUIRED');
  const read=(d:typeof readDefinitions[number])=>async(raw:unknown,ctx:MarketingExecutionContext)=>{
    const input:Record<string,string>=z.object({[d.field]:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)}).strict().parse(raw);
    if(!ctx?.tenantId?.trim()||!ctx.actorId?.trim()||!ctx.idempotencyKey?.trim()||!ctx.signal)throw Error('MARKETING_EXECUTION_CONTEXT_REQUIRED');
    ctx.signal.throwIfAborted();
    if(!host)throw Error('MARKETING_DELEGATED_CLIENT_REQUIRED');
    const client=await host.resolveClient(Object.freeze({...ctx,capabilityId:d.id,input:Object.freeze({...input})}));
    ctx.signal.throwIfAborted();
    const tool=findTool(d.id);if(!tool)throw Error('MARKETING_TOOL_MISSING');
    const result=await tool.invoke(client,input,ctx);
    ctx.signal.throwIfAborted();
    // The service returns tenantId on all three persisted resource records.
    // Reject a foreign record even when its resource ID happens to match.
    // The host still owns authorization; this is a second boundary check.
    const scope=z.object({tenantId:ID}).parse(result);
    if(scope.tenantId!==ctx.tenantId)throw Error('MARKETING_TENANT_BINDING_MISMATCH');
    const output=d.output.parse(result);
    if(output.id!==input[d.field])throw Error('MARKETING_RESOURCE_BINDING_MISMATCH');
    return {output,outcome:'confirmed' as const};
  };
  return {
    manifest:structuredClone(marketingManifest),
    executors:{
      marketing_segment_audience:async (raw:unknown,ctx:MarketingExecutionContext)=>{
        const request=SegmentAudienceInput.parse(raw);
        if(!ctx?.tenantId?.trim()||!ctx.actorId?.trim()||!ctx.idempotencyKey?.trim()||!ctx.signal)
          throw Error('MARKETING_EXECUTION_CONTEXT_REQUIRED');
        ctx.signal.throwIfAborted();
        const projection=parseAuthorizedSnapshot(await reader.resolveAuthorizedSnapshot(Object.freeze({...request,
          tenantId:ctx.tenantId,actorId:ctx.actorId,idempotencyKey:ctx.idempotencyKey,signal:ctx.signal})));
        ctx.signal.throwIfAborted();
        if(projection.snapshotRef!==request.snapshotRef||projection.criteriaRef!==request.criteriaRef||projection.revision!==request.revision)
          throw Error('MARKETING_SNAPSHOT_BINDING_MISMATCH');
        const result=segmentAuthorizedSnapshot(projection);
        // Keep subject references and per-contact reasons inside the SDK.
        // Neither the model nor the parent execution receipt receives a list.
        const {version,snapshotRef,criteriaRef,revision,metrics}=result;
        return {output:{version,snapshotRef,criteriaRef,revision,metrics},outcome:'confirmed' as const};
      },
      marketing_campaign_status:read(readDefinitions[0]),
      marketing_report_read:read(readDefinitions[1]),
      marketing_brief_read:read(readDefinitions[2]),
    },
  };
}
