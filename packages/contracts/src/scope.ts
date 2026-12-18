import { z } from 'zod';
import { Id } from './ids.js';

export const PartnerScope = z.strictObject({ partnerId: Id });
export type PartnerScope = z.infer<typeof PartnerScope>;

// A school is identified by partner and school together. One ID alone never addresses a school.
export const SchoolScope = z.strictObject({ ...PartnerScope.shape, schoolId: Id });
export type SchoolScope = z.infer<typeof SchoolScope>;

export const ClassScope = z.strictObject({ ...SchoolScope.shape, classId: Id });
export type ClassScope = z.infer<typeof ClassScope>;

export const StudentScope = z.strictObject({ ...ClassScope.shape, studentId: Id });
export type StudentScope = z.infer<typeof StudentScope>;
