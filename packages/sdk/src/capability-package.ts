import { z } from 'zod';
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
export const marketingManifest = {
  packageName:'@agntia/marketing-sdk',version:'0.1.0',contractVersion:1 as const,
  origin:'agntia-marketing',capabilities:[marketingSegmentContract],
};

/** Factory is a composition boundary, not a grant. No global mutable reader.
 * C8 loader must pin the final artifact and the host must authorize the read. */
export function createMarketingCapabilityPackage(reader: AuthorizedSnapshotReader) {
  if(typeof reader?.resolveAuthorizedSnapshot!=='function')throw Error('MARKETING_SNAPSHOT_READER_REQUIRED');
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
    },
  };
}
