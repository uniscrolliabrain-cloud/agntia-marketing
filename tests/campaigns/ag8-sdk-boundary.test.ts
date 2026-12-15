import {describe,it,expect,vi} from 'vitest';
import {MarketingClient,findTool} from '@agntia/sdk';
describe('AG08 SDK boundary',()=>{
 it('allows only the metrics query and prevents redirects',async()=>{
  const fetchImpl=vi.fn(async(_url:RequestInfo|URL,_init?:RequestInit)=>new Response('[]'));
  const client=new MarketingClient({baseUrl:'https://synthetic.test',token:'synthetic',fetchImpl});
  await findTool('marketing_metrics_read')!.invoke(client,{metric:'orders & sales'});
  expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://synthetic.test/v1/marketing/observations?metric=orders%20%26%20sales');
  expect(fetchImpl.mock.calls[0]?.[1]?.redirect).toBe('error');
  await expect(client.call({capability:'marketing.observation.read',method:'GET',path:'/v1/marketing/observations?metric=x&tenantId=foreign'})).rejects.toThrow('query_not_allowlisted');
  expect(fetchImpl).toHaveBeenCalledTimes(1);
 });
 it('strips private audience references from a successful service envelope',async()=>{
  const fetchImpl=vi.fn(async()=>new Response(JSON.stringify({status:'ok',operationId:'op_test',payload:{eligibleCount:1,excludedCount:0,ruleHash:'hash',eligibleRefs:['private-ref'],excludedSample:[]}})));
  const client=new MarketingClient({baseUrl:'https://synthetic.test',token:'synthetic',fetchImpl});
  const result=await findTool('marketing_audience_preview')!.invoke(client,{rule:{purpose:'marketing',channel:'email'}},{idempotencyKey:'claim'});
  expect(result).toEqual({status:'ok',operationId:'op_test',payload:{eligibleCount:1,excludedCount:0,ruleHash:'hash'}});
  expect(JSON.stringify(result)).not.toContain('private-ref');
 });
});
