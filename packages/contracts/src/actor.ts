import { z } from 'zod';
import { Id } from './ids.js';
import { BranchScope, PartnerScope } from './scope.js';

// Only the roles S1 exercises. Other roles join with the feature that first needs them.
export const ActorRole = z.enum(['PARTNER_STAFF', 'TEACHER']);
export type ActorRole = z.infer<typeof ActorRole>;

// A school or class grant does not carry the school's branch, so moving a school to another
// branch neither widens nor revokes it. Only a branch grant is judged by the branch.
const SchoolGrantScope = z.strictObject({ ...PartnerScope.shape, schoolId: Id });
const ClassGrantScope = z.strictObject({ ...SchoolGrantScope.shape, classId: Id });

// One role over one assigned scope: a partner, a branch, a school or a class.
export const Grant = z.strictObject({
  role: ActorRole,
  scope: z.union([ClassGrantScope, SchoolGrantScope, BranchScope, PartnerScope]),
});
export type Grant = z.infer<typeof Grant>;

// The authenticated user with the grants currently in force. Which role may hold which scope
// is policy and is not decided here.
export const Actor = z.strictObject({ userId: Id, grants: z.array(Grant) });
export type Actor = z.infer<typeof Actor>;

type Target = Readonly<{
  partnerId: string;
  branchId?: string;
  schoolId?: string;
  classId?: string;
}>;

// Returns the grants whose scope contains the stored target: every key the grant names must
// equal the target's. A class grant therefore never matches a target without classId, such as
// a school-wide photo; resolve the class it is linked to first. Likewise a branch grant never
// matches a target without branchId. The server
// still confirms that the target really belongs to that scope, and IDs sent in a request body
// prove nothing.
export function grantsCovering(actor: Actor, target: Target) {
  return actor.grants.filter(({ scope }) => {
    if (typeof target.partnerId !== 'string' || scope.partnerId !== target.partnerId) return false;
    if ('branchId' in scope && scope.branchId !== target.branchId) return false;
    if ('schoolId' in scope && scope.schoolId !== target.schoolId) return false;
    return !('classId' in scope) || scope.classId === target.classId;
  });
}
