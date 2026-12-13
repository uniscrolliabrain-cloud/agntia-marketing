import { describe, it, expect } from 'vitest';
import { segmentAuthorizedSnapshot } from '@agntia/sdk';

const contact = (subjectRef: string, extra = {}) => ({
  subjectRef, country:'ES', locale:'es', lifecycleStage:'lead', interestTopic:'software',
  engagedDays:10, isBusiness:true, consent:{marketing:true}, suppressed:false, ...extra,
});
const snapshot = (contacts: unknown[]) => ({
  snapshotRef:'snap-1', criteriaRef:'criteria-1', revision:'rev-1',
  rule:{purpose:'marketing',channel:'email',locale:'es',
    include:[{field:'country',op:'eq',value:'ES'}],
    exclude:[{field:'lifecycleStage',op:'eq',value:'customer'}]},
  contacts,
});
describe('AG8 authorized segmentation', () => {
  it('deduplicates and excludes blocked, missing consent, conflicting and rule-mismatching subjects', () => {
    const rows=[contact('a'),contact('a'),contact('b',{suppressed:true}),
      contact('c',{consent:{}}),contact('d'),contact('d',{consent:{marketing:false}}),
      contact('e',{country:'FR'}),contact('f',{lifecycleStage:'customer'}),contact('g',{locale:'en'})];
    const out=segmentAuthorizedSnapshot(snapshot(rows));
    expect(out.eligibleRefs).toEqual(['a']);
    expect(out.metrics).toMatchObject({inputRows:9,uniqueSubjects:7,duplicateRows:2,eligibleCount:1,excludedCount:6});
    expect(out.excluded).toEqual([
      {subjectRef:'b',reasonCodes:['suppressed']},
      {subjectRef:'c',reasonCodes:['no_consent_for_purpose']},
      {subjectRef:'d',reasonCodes:['conflicting_duplicate','no_consent_for_purpose']},
      {subjectRef:'e',reasonCodes:['not_matching_include']},
      {subjectRef:'f',reasonCodes:['excluded_by_rule']},
      {subjectRef:'g',reasonCodes:['locale_mismatch']},
    ]);
    expect(segmentAuthorizedSnapshot(snapshot([...rows].reverse()))).toEqual(out);
    expect(JSON.stringify(segmentAuthorizedSnapshot(snapshot([...rows].reverse())))).toBe(JSON.stringify(out));
  });
  it('fails closed on malformed criteria and unrecognized fields', () => {
    const s=snapshot([contact('a')]);
    expect(()=>segmentAuthorizedSnapshot({...s,rule:{...s.rule,exclude:[{field:'engagedDays',op:'gte',value:'10'}]}})).toThrow('MARKETING_INVALID_CRITERION');
    expect(()=>segmentAuthorizedSnapshot(snapshot([contact('a',{email:'private@example.test'})]))).toThrow();
    expect(()=>segmentAuthorizedSnapshot({...s,tenantId:'other'})).toThrow();
  });
  it('handles empty input and does not mutate supplied projection', () => {
    const s=snapshot([contact('a')]);const before=JSON.stringify(s);
    segmentAuthorizedSnapshot(s);expect(JSON.stringify(s)).toBe(before);
    expect(segmentAuthorizedSnapshot(snapshot([])).metrics).toMatchObject({inputRows:0,eligibleCount:0,excludedCount:0});
  });
});
