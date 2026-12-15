import {describe,it,expect,vi} from 'vitest';
import {createMarketingCapabilityPackage} from '@agntia/sdk';
const request={snapshotRef:'snap',criteriaRef:'rule',revision:'rev'};
const ctx={tenantId:'tenant-a',actorId:'actor',idempotencyKey:'claim',signal:new AbortController().signal};
const snapshot={...request,rule:{purpose:'marketing',channel:'email'},contacts:[{subjectRef:'private-ref',country:'ES',locale:'es',lifecycleStage:'lead',interestTopic:'software',engagedDays:0,isBusiness:true,consent:{marketing:true},suppressed:false}]};
describe('AG08 C8 package',()=>{
 it('passes exact host context and returns aggregate evidence only',async()=>{
  const resolveAuthorizedSnapshot=vi.fn(async()=>snapshot);
  const pkg=createMarketingCapabilityPackage({resolveAuthorizedSnapshot});
  expect(pkg.manifest.capabilities.map(c=>c.id)).toEqual(Object.keys(pkg.executors));
  const result=await pkg.executors.marketing_segment_audience(request,ctx);
  expect(resolveAuthorizedSnapshot).toHaveBeenCalledWith({...request,...ctx});
  expect(result.output.metrics.eligibleCount).toBe(1);
  expect(JSON.stringify(result)).not.toContain('private-ref');
  expect(result.outcome).toBe('confirmed');
 });
 it('rejects model supplied contacts and mismatched revision',async()=>{
  const resolveAuthorizedSnapshot=vi.fn(async()=>({...snapshot,revision:'foreign'}));
  const run=createMarketingCapabilityPackage({resolveAuthorizedSnapshot}).executors.marketing_segment_audience;
  await expect(run({...request,contacts:[]},ctx)).rejects.toThrow();
  expect(resolveAuthorizedSnapshot).not.toHaveBeenCalled();
  await expect(run(request,ctx)).rejects.toThrow('MARKETING_SNAPSHOT_BINDING_MISMATCH');
 });
 it('cancels before host resolution',async()=>{
  const controller=new AbortController();controller.abort();
  const resolveAuthorizedSnapshot=vi.fn(async()=>snapshot);
  await expect(createMarketingCapabilityPackage({resolveAuthorizedSnapshot}).executors.marketing_segment_audience(request,{...ctx,signal:controller.signal})).rejects.toThrow();
  expect(resolveAuthorizedSnapshot).not.toHaveBeenCalled();
 });
});
