import { eligibilityReasons, matchesAudienceCondition } from '@agntia/contracts';
import { parseAuthorizedSnapshot, SEGMENTATION_PORT_VERSION, type AuthorizedSnapshot } from './authorized-snapshot';
type Contact = AuthorizedSnapshot['contacts'][number];

/** Pure evaluation; no persistence, clock, random IDs, network or credentials.
 * The parent must authorize and resolve this immutable projection beforehand. */
export function segmentAuthorizedSnapshot(raw: unknown) {
  const snapshot = parseAuthorizedSnapshot(raw);
  const {rule} = snapshot;
  // Reject mismatched criterion operand types instead of silently widening a segment.
  for (const cond of [...rule.include, ...rule.exclude]) {
    const expected = cond.field === 'engagedDays' ? 'number' :
      cond.field === 'isBusiness' || cond.field === 'consentPurpose' ? 'boolean' : 'string';
    if (cond.op === 'exists') continue;
    if (cond.op === 'in' ? expected !== 'string' || !Array.isArray(cond.value) :
        cond.op === 'gte' || cond.op === 'lte' ? expected !== 'number' || typeof cond.value !== 'number' :
        typeof cond.value !== expected) throw Error('MARKETING_INVALID_CRITERION');
  }
  const groups = new Map<string, Contact[]>();
  for (const contact of snapshot.contacts) {
    const group = groups.get(contact.subjectRef) ?? [];
    group.push(contact);
    groups.set(contact.subjectRef, group);
  }
  const eligibleRefs: string[] = [];
  const excluded: {subjectRef: string; reasonCodes: string[]}[] = [];
  let duplicateRows = 0;
  const exclusionCounts: Record<string, number> = {};
  for (const subjectRef of [...groups.keys()].sort()) {
    const group = groups.get(subjectRef)!;
    duplicateRows += group.length - 1;
    const reasons = new Set<string>();
    // Any contradictory duplicate is excluded; never choose the most permissive row.
    const fingerprint = (c: Contact) => JSON.stringify([c.country,c.locale,c.lifecycleStage,c.interestTopic,c.engagedDays,c.isBusiness,c.suppressed, Object.entries(c.consent).sort(([a],[b])=>a<b?-1:a>b?1:0)]);
    if (new Set(group.map(fingerprint)).size > 1) reasons.add('conflicting_duplicate');
    for (const contact of group) {
      for (const reason of eligibilityReasons(contact,rule.purpose)) reasons.add(reason);
      if (rule.locale && contact.locale !== rule.locale) reasons.add('locale_mismatch');
      if (!rule.include.every(c=>matchesAudienceCondition(contact,rule,c))) reasons.add('not_matching_include');
      if (rule.exclude.some(c=>matchesAudienceCondition(contact,rule,c))) reasons.add('excluded_by_rule');
    }
    const reasonCodes = [...reasons].sort();
    if (!reasonCodes.length) eligibleRefs.push(subjectRef);
    else {
      excluded.push({subjectRef,reasonCodes});
      for (const reason of reasonCodes) exclusionCounts[reason] = (exclusionCounts[reason] ?? 0)+1;
    }
  }
  return {version:SEGMENTATION_PORT_VERSION,snapshotRef:snapshot.snapshotRef,criteriaRef:snapshot.criteriaRef,revision:snapshot.revision,
    eligibleRefs,excluded,metrics:{inputRows:snapshot.contacts.length,uniqueSubjects:groups.size,duplicateRows,eligibleCount:eligibleRefs.length,excludedCount:excluded.length,exclusionCounts}};
}
