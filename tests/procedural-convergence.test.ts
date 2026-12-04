import {describe,it,expect} from 'vitest';
import {prepareResearchBrief,calculateCohortConversion} from '../packages/core/src/procedural';
const c={datasetRef:'fixture',definitionRef:'unique-leads-v1',window:{from:'2026-12-01T00:00:00Z',to:'2026-12-02T00:00:00Z'},eligible:10,converted:2,coverage:1};
describe('procedural evidence',()=>{
 it('separates hypotheses',()=>{const r=prepareResearchBrief({subject:'fixture',objective:'research',evidence:[{sourceRef:'s',observedAt:c.window.from,statement:'possible loss',kind:'hypothesis',limitations:[]}]});expect(r.observations).toHaveLength(0);expect(r.state).toBe('insufficient_evidence');});
 it('calculates cohort rate',()=>expect(calculateCohortConversion(c).rate).toBe(.2));
 it('distinguishes missing partial and empty',()=>{for(const p of [{converted:null},{coverage:.5},{eligible:0,converted:0}])expect(calculateCohortConversion({...c,...p}).rate).toBeNull();});
 it('rejects invalid counts and window',()=>{expect(()=>calculateCohortConversion({...c,converted:11})).toThrow();expect(()=>calculateCohortConversion({...c,window:{from:c.window.to,to:c.window.from}})).toThrow();});
});
