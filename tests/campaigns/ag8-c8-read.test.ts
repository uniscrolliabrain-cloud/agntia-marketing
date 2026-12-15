import {describe,it,expect,vi} from 'vitest';
import {createMarketingCapabilityPackage,MarketingClient} from '@agntia/sdk';
const ctx={tenantId:'a',actorId:'same',idempotencyKey:'claim',signal:new AbortController().signal};
const reader={resolveAuthorizedSnapshot:async()=>{throw Error('unexpected snapshot');}};
describe('governed C8 reads',()=>{
 it('binds exact resource, strips unrelated response fields and preserves parity',async()=>{
  const fetchImpl=vi.fn(async()=>new Response(JSON.stringify({id:'cmp_1',version:2,state:'draft',privateField:'secret'})));
  const resolveClient=vi.fn(async()=>new MarketingClient({baseUrl:'https://synthetic.test',token:'synthetic',fetchImpl}));
  const pkg=createMarketingCapabilityPackage(reader,{resolveClient});
  expect(pkg.manifest.capabilities.map(c=>c.id)).toEqual(Object.keys(pkg.executors));
  expect(pkg.manifest.capabilities.find(c=>c.id==='marketing_campaign_status')?.outputs.schema.required).toEqual(['id','version','state']);
  const result=await pkg.executors.marketing_campaign_status({campaignId:'cmp_1'},ctx);
  expect(resolveClient).toHaveBeenCalledWith({...ctx,capabilityId:'marketing_campaign_status',input:{campaignId:'cmp_1'}});
  expect(result.output).toEqual({id:'cmp_1',version:2,state:'draft'});
 });
 it('denies missing host and foreign result',async()=>{
  await expect(createMarketingCapabilityPackage(reader).executors.marketing_campaign_status({campaignId:'cmp_1'},ctx)).rejects.toThrow('MARKETING_DELEGATED_CLIENT_REQUIRED');
  const resolveClient=vi.fn(async()=>new MarketingClient({baseUrl:'https://synthetic.test',token:'synthetic',fetchImpl:async()=>new Response(JSON.stringify({id:'foreign',version:2,state:'draft'}))}));
  await expect(createMarketingCapabilityPackage(reader,{resolveClient}).executors.marketing_campaign_status({campaignId:'cmp_1'},ctx)).rejects.toThrow('MARKETING_RESOURCE_BINDING_MISMATCH');
 });
});
