import { z } from 'zod';
import { AudienceRuleSchema, ID, Locale, Purpose } from '@agntia/contracts';

/** Immutable projection supplied by the parent, not a local CRM import.
 * Only opaque subject references and allowlisted attributes cross this port. */
export const AuthorizedSnapshotSchema = z.object({
  snapshotRef: ID,
  criteriaRef: ID,
  revision: ID,
  rule: AudienceRuleSchema,
  contacts: z.array(z.object({
    subjectRef: ID,
    country: z.string().regex(/^[A-Z]{2}$/),
    locale: Locale,
    lifecycleStage: z.enum(['lead','mql','customer','churned']),
    interestTopic: z.string().max(64),
    engagedDays: z.number().int().nonnegative().finite(),
    isBusiness: z.boolean(),
    consent: z.record(Purpose, z.boolean()),
    suppressed: z.boolean(),
  }).strict()).max(5000),
}).strict();
export type AuthorizedSnapshot = z.infer<typeof AuthorizedSnapshotSchema>;
export const SEGMENTATION_PORT_VERSION = '1.0.0' as const;

/** Validate the installation boundary without granting execution authority. */
export function parseAuthorizedSnapshot(raw: unknown): AuthorizedSnapshot {
  return AuthorizedSnapshotSchema.parse(raw);
}
