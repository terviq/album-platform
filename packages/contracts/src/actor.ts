import { z } from 'zod';
import { Id } from './ids.js';
import { ClassScope, PartnerScope, SchoolScope } from './scope.js';

// Only the roles S1 exercises. Other roles join with the feature that first needs them.
export const ActorRole = z.enum(['PARTNER_STAFF', 'TEACHER']);
export type ActorRole = z.infer<typeof ActorRole>;

// One role over one assigned scope: a partner, a school or a class.
export const Grant = z.strictObject({
  role: ActorRole,
  scope: z.union([ClassScope, SchoolScope, PartnerScope]),
});
export type Grant = z.infer<typeof Grant>;

// The authenticated user with the grants currently in force. Which role may hold which scope
// is policy and is not decided here.
export const Actor = z.strictObject({ userId: Id, grants: z.array(Grant) });
export type Actor = z.infer<typeof Actor>;

type Target = Readonly<{ partnerId: string; schoolId?: string; classId?: string }>;

// Returns the grants whose scope contains the stored target: every key the grant names must
// equal the target's. A class grant therefore never matches a target without classId, such as
// a school-wide photo; resolve the class it is linked to first. The server still confirms that
// the target really belongs to that scope, and IDs sent in a request body prove nothing.
export function grantsCovering(actor: Actor, target: Target) {
  return actor.grants.filter(({ scope }) => {
    if (typeof target.partnerId !== 'string' || scope.partnerId !== target.partnerId) return false;
    if ('schoolId' in scope && scope.schoolId !== target.schoolId) return false;
    return !('classId' in scope) || scope.classId === target.classId;
  });
}
