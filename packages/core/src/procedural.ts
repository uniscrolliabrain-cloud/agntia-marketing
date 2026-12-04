import {z} from 'zod';
const ref=z.string().trim().min(1).max(256);
export const researchEvidenceSchema=z.object({sourceRef:ref,observedAt:z.string().datetime(),statement:z.string().trim().min(1).max(4000),kind:z.enum(['observation','hypothesis']),limitations:z.array(ref).max(30)}).strict();
export const researchBriefSchema=z.object({subject:ref,objective:ref,evidence:z.array(researchEvidenceSchema).max(500)}).strict();
export function prepareResearchBrief(raw:unknown){
 const b=researchBriefSchema.parse(raw);
 return {subject:b.subject,objective:b.objective,observations:b.evidence.filter(e=>e.kind==='observation'),hypotheses:b.evidence.filter(e=>e.kind==='hypothesis'),state:b.evidence.some(e=>e.kind==='observation')?'review_required':'insufficient_evidence',proposalsOnly:true as const};
}
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const conversionCohortSchema=z.object({datasetRef:ref,definitionRef:ref,window:z.object({from:z.string().datetime(),to:z.string().datetime()}).strict(),eligible:count.nullable(),converted:count.nullable(),coverage:z.number().min(0).max(1)}).strict();
export function calculateCohortConversion(raw:unknown){
 const c=conversionCohortSchema.parse(raw);
 if(Date.parse(c.window.to)<=Date.parse(c.window.from))throw Error('INVALID_WINDOW');
 if(c.eligible!==null&&c.converted!==null&&c.converted>c.eligible)throw Error('INVALID_COHORT');
 const reason=c.eligible===null||c.converted===null?'missing':c.coverage!==1?'partial_coverage':c.eligible===0?'empty_cohort':null;
 return {...c,rate:reason===null?c.converted!/c.eligible!:null,state:reason??'observed',causal:false as const};
}
