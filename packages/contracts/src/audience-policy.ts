import type { AudienceRule, Purpose } from './domain';

export interface AudienceFacts {
  country: string;
  locale: string;
  lifecycleStage: string;
  interestTopic: string;
  engagedDays: number;
  isBusiness: boolean;
  consent: Partial<Record<Purpose, boolean>>;
  suppressed: boolean;
}
export function eligibilityReasons(contact: AudienceFacts, purpose: Purpose): string[] {
  const reasons: string[] = [];
  if (contact.suppressed) reasons.push('suppressed');
  if (contact.consent[purpose] !== true) reasons.push('no_consent_for_purpose');
  return reasons;
}
export function matchesAudienceCondition(contact: AudienceFacts, rule: AudienceRule, cond: AudienceRule['include'][number]): boolean {
  const value = cond.field === 'consentPurpose' ? contact.consent[rule.purpose] === true : contact[cond.field];
  switch (cond.op) {
    case 'eq': return value === cond.value;
    case 'neq': return value !== cond.value;
    case 'in': return Array.isArray(cond.value) && cond.value.includes(String(value));
    case 'gte': return typeof value === 'number' && typeof cond.value === 'number' && value >= cond.value;
    case 'lte': return typeof value === 'number' && typeof cond.value === 'number' && value <= cond.value;
    case 'exists': return value !== undefined && value !== null;
  }
}
