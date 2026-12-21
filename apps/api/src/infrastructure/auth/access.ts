import { type Actor, grantsCovering } from '@album/contracts';
import { ApiError } from '../http/api-error.js';

// Pass the scope read from storage, never IDs taken from the request. A target outside the
// actor's grants answers like a missing one, so its existence stays hidden.
export function requireGrants(actor: Actor, stored: Parameters<typeof grantsCovering>[1]) {
  const grants = grantsCovering(actor, stored);
  if (grants.length === 0) throw new ApiError('NOT_FOUND');
  return grants;
}
