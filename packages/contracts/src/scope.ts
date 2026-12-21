import { z } from 'zod';
import { Id } from './ids.js';

export const PartnerScope = z.strictObject({ partnerId: Id });
export type PartnerScope = z.infer<typeof PartnerScope>;

// A branch belongs to one partner. Two partners never share a branch.
export const BranchScope = z.strictObject({ ...PartnerScope.shape, branchId: Id });
export type BranchScope = z.infer<typeof BranchScope>;

// A school is identified by partner and school together. One ID alone never addresses a school.
// On a stored target, branchId is the branch the school is assigned to now. Grants name schools
// and classes without it; see actor.ts.
export const SchoolScope = z.strictObject({ ...BranchScope.shape, schoolId: Id });
export type SchoolScope = z.infer<typeof SchoolScope>;

export const ClassScope = z.strictObject({ ...SchoolScope.shape, classId: Id });
export type ClassScope = z.infer<typeof ClassScope>;

export const StudentScope = z.strictObject({ ...ClassScope.shape, studentId: Id });
export type StudentScope = z.infer<typeof StudentScope>;
