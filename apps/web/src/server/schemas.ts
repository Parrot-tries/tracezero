import { z } from 'zod';
import { projectSettingsSchema, validateProjectBaseUrl } from '@tracezero/journey-schema';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const registerSchema = z.strictObject({
  name: z.string().trim().min(1, 'Name is required').max(80, 'Name must be at most 80 characters'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .regex(EMAIL_RE, 'Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});

export const loginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().min(1, 'Email is required').max(254),
  password: z.string().min(1, 'Password is required').max(200),
});

const nameField = z.string().trim().min(1, 'Name is required').max(100, 'Name must be at most 100 characters');
const descriptionField = z.string().trim().max(1000, 'Description must be at most 1000 characters');
const baseUrlField = z
  .string()
  .trim()
  .min(1, 'Base URL is required')
  .max(500)
  .refine((value) => validateProjectBaseUrl(value).ok, 'Base URL must be an absolute http(s) URL without credentials.');

export const projectCreateSchema = z.strictObject({
  name: nameField,
  description: descriptionField.optional().default(''),
  baseUrl: baseUrlField,
});

export const projectUpdateSchema = z.strictObject({
  name: nameField.optional(),
  description: descriptionField.optional(),
  baseUrl: baseUrlField.optional(),
  settings: projectSettingsSchema.optional(),
});

export const journeyStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']);

export const journeyCreateSchema = z.strictObject({
  name: nameField,
  description: descriptionField.optional().default(''),
  definition: z.unknown().optional(),
});

export const journeyUpdateSchema = z.strictObject({
  name: nameField.optional(),
  description: descriptionField.optional(),
  definition: z.unknown().optional(),
  status: journeyStatusSchema.optional(),
});

export const journeyValidateSchema = z.strictObject({
  definition: z.unknown().optional(),
});

export const executeSchema = z.strictObject({
  triggerType: z.enum(['MANUAL', 'API', 'DEMO']).optional(),
  startAtStepId: z.string().min(1).max(80).optional(),
});

export const baselineCreateSchema = z.strictObject({
  evidenceId: z.string().min(1).max(80),
  label: z.string().trim().max(120).optional(),
});

export const compareSchema = z.strictObject({
  executionId: z.string().min(1).max(80),
});

export const idParamSchema = z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/, 'Invalid identifier.');
