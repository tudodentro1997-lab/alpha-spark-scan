import { z } from 'zod';

// ─── Auth Schemas ────────────────────────────────────────────────

export const loginSchema = z.object({
  email: z.string().email('E-mail inválido.').max(320).transform(v => v.toLowerCase().trim()),
  password: z.string().min(1, 'Senha obrigatória.').max(128)
});

export const registerSchema = z.object({
  email: z.string().email('E-mail inválido.').max(320).transform(v => v.toLowerCase().trim()),
  password: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres.').max(128),
  name: z.string().max(100).optional()
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('E-mail inválido.').max(320).transform(v => v.toLowerCase().trim())
});

export const resetPasswordSchema = z.object({
  email: z.string().email('E-mail inválido.').max(320).transform(v => v.toLowerCase().trim()),
  code: z.string().length(6, 'Código deve ter 6 dígitos.'),
  newPassword: z.string().min(6, 'Senha deve ter no mínimo 6 caracteres.').max(128)
});

export const verifyOTPSchema = z.object({
  email: z.string().email('E-mail inválido.').max(320).transform(v => v.toLowerCase().trim()),
  code: z.string().length(6, 'Código deve ter 6 dígitos.')
});

export const sendCodeSchema = z.object({
  email: z.string().email('E-mail inválido.').max(320).transform(v => v.toLowerCase().trim())
});

export const googleLoginSchema = z.object({
  uid: z.string().min(1, 'UID obrigatório.'),
  email: z.string().email('E-mail inválido.').max(320).transform(v => v.toLowerCase().trim()),
  name: z.string().max(200).optional(),
  photo: z.string().max(2048).optional(),
  idToken: z.string().min(100, 'ID Token obrigatório para login seguro.')
});

// ─── Stripe Schemas ──────────────────────────────────────────────

const validPlanTypes = [
  'plus', 'plus_quarterly', 'plus_annual',
  'pro', 'pro_quarterly', 'pro_annual',
  'ultra', 'ultra_quarterly', 'ultra_annual',
  'credits100', 'credits300', 'credits500', 'credits1500'
];

export const checkoutSchema = z.object({
  planType: z.enum(validPlanTypes, { errorMap: () => ({ message: 'Plano inválido.' }) })
});

// ─── General Schemas ─────────────────────────────────────────────

export const activeSegmentSchema = z.object({
  activeSegment: z.enum(['all', 'crypto', 'forex', 'stock', 'commodity'], {
    errorMap: () => ({ message: 'Segmento inválido.' })
  })
});

export const toggleSchema = z.object({
  enabled: z.boolean({ required_error: 'Campo enabled obrigatório.' })
});
