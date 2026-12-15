#!/usr/bin/env node
/**
 * Verifica que los tarballs de `npm run pack:sdk` **se instalan y se usan** como
 * los consumiría el repo padre: `npm install` real del `.tgz`, import ESM real,
 * cliente real y bridge de eventos real.
 *
 * No publica en ningún registro y no necesita credenciales. Si el registro no
 * responde, `zod` no se instala y el script falla: eso es un fallo real del
 * entorno, no un PASS.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const npmDir = join(root, 'dist', 'npm');
const consumer = join(npmDir, 'consumer');
const VERSION = '0.1.0';

execFileSync(process.execPath, [join(root, 'scripts', 'pack-packages.mjs')], { cwd: root, stdio: 'inherit' });

rmSync(consumer, { recursive: true, force: true });
mkdirSync(consumer, { recursive: true });
writeFileSync(join(consumer, 'package.json'), `${JSON.stringify({ name: 'agntia-sdk-consumer', private: true, version: '0.0.0', type: 'module' }, null, 2)}\n`);

const install = (tarball) =>
  execFileSync('npm', ['install', '--no-audit', '--no-fund', '--silent', tarball], { cwd: consumer, stdio: 'inherit' });

// Contratos primero: así `@agntia/sdk` ve su dependencia ya resuelta y no se
// intenta bajar `@agntia/contracts` del registro, donde no existe.
install(join(npmDir, `agntia-marketing-contracts-${VERSION}.tgz`));
install(join(npmDir, `agntia-marketing-sdk-${VERSION}.tgz`));

writeFileSync(
  join(consumer, 'check.mjs'),
  `import assert from 'node:assert/strict';
import { MarketingClient, TOOLS, toParentEvent, parseAuthorizedSnapshot, SEGMENTATION_PORT_VERSION, segmentAuthorizedSnapshot, createMarketingCapabilityPackage } from '@agntia/marketing-sdk';
import { CONTRACT_VERSION, MarketingError, PARENT_EVENT_MAP } from '@agntia/marketing-contracts';

assert.equal(SEGMENTATION_PORT_VERSION, '1.0.0');
const snapshot = {snapshotRef:'snap',criteriaRef:'rule',revision:'rev',rule:{purpose:'marketing',channel:'email'},contacts:[]};
assert.deepEqual(parseAuthorizedSnapshot(snapshot).contacts, []);
const segmented = segmentAuthorizedSnapshot({...snapshot, contacts:[{subjectRef:'a',country:'ES',locale:'es',lifecycleStage:'lead',interestTopic:'software',engagedDays:0,isBusiness:true,consent:{marketing:true},suppressed:false}]});
assert.deepEqual(segmented.eligibleRefs,['a']);
assert.equal(segmented.metrics.eligibleCount,1);
const pkg = createMarketingCapabilityPackage({resolveAuthorizedSnapshot:async()=>snapshot});
assert.equal(pkg.manifest.packageName,'@agntia/marketing-sdk');
assert.deepEqual(pkg.manifest.capabilities.map(c=>c.id),Object.keys(pkg.executors));
const result=await pkg.executors.marketing_segment_audience({snapshotRef:'snap',criteriaRef:'rule',revision:'rev'},{tenantId:'tenant',actorId:'actor',idempotencyKey:'claim',signal:new AbortController().signal});
assert.equal(result.output.metrics.eligibleCount,0);
const fixtures = {
  '/v1/marketing/campaigns/cmp_1': {tenantId:'tenant',id:'cmp_1',version:2,state:'draft',privateField:'omit'},
  '/v1/marketing/reports/rep_1': {tenantId:'tenant',id:'rep_1',hash:'synthetic',generatedAt:'2026-12-15T00:00:00Z',expiresAt:'2026-12-16T00:00:00Z',stale:false,metrics:[{name:'orders',kind:'descriptive',value:null,coverage:0,freshnessMinutes:null}],datasetRefs:['omit']},
  '/v1/marketing/briefs': [{tenantId:'tenant',id:'brf_1',version:1,status:'draft',privateField:'omit'}],
};
const boundCalls=[];
const host={resolveClient:async request=>{
  assert.equal(request.tenantId,'tenant');
  assert.equal(request.actorId,'actor');
  boundCalls.push(request.capabilityId);
  return new MarketingClient({baseUrl:'https://synthetic.test',token:'synthetic',fetchImpl:async(url,init)=>{
    assert.equal(init.method,'GET');
    assert.equal(init.redirect,'error');
    const data=fixtures[new URL(url).pathname];
    assert.ok(data,'unexpected SDK path');
    return new Response(JSON.stringify(data));
  }});
}};
const governed=createMarketingCapabilityPackage({resolveAuthorizedSnapshot:async()=>snapshot},host);
const context={tenantId:'tenant',actorId:'actor',idempotencyKey:'claim',signal:new AbortController().signal};
assert.deepEqual((await governed.executors.marketing_campaign_status({campaignId:'cmp_1'},context)).output,{id:'cmp_1',version:2,state:'draft'});
assert.deepEqual((await governed.executors.marketing_brief_read({briefId:'brf_1'},context)).output,{id:'brf_1',version:1,status:'draft'});
const report=await governed.executors.marketing_report_read({reportId:'rep_1'},context);
assert.equal(report.output.metrics[0].value,null);
assert.equal(report.output.stale,false);
assert.ok(!JSON.stringify(report).includes('datasetRefs'));
assert.deepEqual(boundCalls,['marketing_campaign_status','marketing_brief_read','marketing_report_read']);
await assert.rejects(governed.executors.marketing_campaign_status({campaignId:'cmp_1',tenantId:'foreign'},context));
await assert.rejects(pkg.executors.marketing_brief_read({briefId:'brf_1'},context),/MARKETING_DELEGATED_CLIENT_REQUIRED/);
const blocked={subjectRef:'private-ref',country:'ES',locale:'es',lifecycleStage:'lead',interestTopic:'software',engagedDays:0,isBusiness:true,consent:{marketing:true},suppressed:true};
const excluded=await createMarketingCapabilityPackage({resolveAuthorizedSnapshot:async()=>({...snapshot,contacts:[blocked]})}).executors.marketing_segment_audience({snapshotRef:'snap',criteriaRef:'rule',revision:'rev'},context);
assert.equal(excluded.output.metrics.excludedCount,1);
assert.equal(excluded.output.metrics.eligibleCount,0);
assert.ok(!JSON.stringify(excluded).includes('private-ref'));

assert.throws(() => parseAuthorizedSnapshot({...snapshot,tenantId:'foreign'}));
const previewTool = TOOLS.find(t => t.name === 'marketing_audience_preview');
assert.ok(previewTool);
await assert.rejects(previewTool.invoke({call:async()=>{throw Error('unexpected network');}}, {rule:{}}), /runtime_claim_required/);
const keys = [];
const stub = {call:async opts => {keys.push(opts.idempotencyKey); return {body:{status:'ok',operationId:'op_test',payload:{eligibleCount:0,excludedCount:0,ruleHash:'synthetic'}}};}};
await previewTool.invoke(stub,{rule:{purpose:'marketing',channel:'email'}},{idempotencyKey:'claim-stable'});
await previewTool.invoke(stub,{rule:{purpose:'marketing',channel:'email'}},{idempotencyKey:'claim-stable'});
assert.deepEqual(keys,['claim-stable','claim-stable']);
assert.match(CONTRACT_VERSION, /^\\d+\\.\\d+\\.\\d+$/);

const calls = [];
const client = new MarketingClient({
  baseUrl: 'http://api.test',
  token: 'tok_test',
  fetchImpl: async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify([{ id: 'brf_1', title: 'brief' }]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  },
});

const tool = TOOLS.find((t) => t.name === 'marketing_brief_read');
assert.ok(tool, 'tool marketing_brief_read missing');
const brief = await tool.invoke(client, { briefId: 'brf_1' });
assert.equal(brief.id, 'brf_1');
assert.equal(calls[0].url, 'http://api.test/v1/marketing/briefs');
assert.equal(calls[0].init.headers.authorization, 'Bearer tok_test');
assert.equal(TOOLS.length, 8, 'the SDK must expose exactly 8 allowlisted tools');

assert.throws(() => new MarketingClient({ baseUrl: 'api.test', token: 'tok' }), /baseUrl_invalid/);
await assert.rejects(
  client.call({ capability: 'marketing.campaign.preview', method: 'GET', path: '/v1/other/thing' }),
  /path_not_allowlisted/,
);

const mapped = Object.keys(PARENT_EVENT_MAP)[0];
assert.ok(mapped, 'PARENT_EVENT_MAP is empty');
const envelope = toParentEvent(
  { type: mapped, payloadRefs: [{ kind: 'campaign', id: 'cmp_1' }] },
  { owner: 'tenant_x', emittedAt: '2026-11-23T00:00:00Z' },
);
assert.equal(envelope.schemaVersion, '1.0');
assert.equal(envelope.source, 'agntia-marketing');
assert.equal(envelope.payload.localId, 'cmp_1');
assert.equal(toParentEvent({ type: 'marketing.not_mapped', payloadRefs: [{ kind: 'x', id: 'y' }] }, { owner: 'o', emittedAt: 'now' }), null);

const error = new MarketingError('INVALID', 'detail');
assert.equal(error.name, 'MarketingError');
assert.equal(error.httpStatus, 422);

console.log(JSON.stringify({ ok: true, tools: TOOLS.length, event: envelope.type, contract: CONTRACT_VERSION }));
`,
);

const stdout = execFileSync(process.execPath, [join(consumer, 'check.mjs')], { cwd: consumer, encoding: 'utf8' }).trim();
console.log(stdout);
console.log(JSON.stringify({ installedInto: consumer, result: 'PASS' }));
