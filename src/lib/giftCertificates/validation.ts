import { z } from 'zod';
import {
  GIFT_CERTIFICATE_MAX_AMOUNT_HNL,
  GIFT_CERTIFICATE_PAYMENT_METHODS,
} from './constants.ts';

const nameSchema = z.string().trim().min(1).max(120);

const dedicationSchema = z
  .string()
  .trim()
  .max(240)
  .optional()
  .transform((value) => (value ? value : undefined));

const paymentMethodSchema = z.enum(GIFT_CERTIFICATE_PAYMENT_METHODS);

const purchaserPhoneSchema = z
  .string()
  .trim()
  .max(20)
  .refine((value) => value === '' || /^\+[1-9]\d{6,14}$/.test(value), {
    message: 'Phone must be a valid E.164 international number',
  })
  .transform((value) => (value ? value : undefined))
  .optional();

const amountHnlSchema = z
  .number()
  .finite()
  .min(0.01)
  .max(GIFT_CERTIFICATE_MAX_AMOUNT_HNL)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-7, {
    message: 'Amount must have at most two decimal places',
  });

const treatmentGiftCertificateSchema = z.strictObject({
  coverageType: z.literal('treatment'),
  treatmentId: z.number().int().positive(),
  beneficiaryName: nameSchema,
  purchaserName: nameSchema,
  purchaserPhone: purchaserPhoneSchema,
  dedication: dedicationSchema,
  paymentMethod: paymentMethodSchema,
});

const fixedAmountGiftCertificateSchema = z.strictObject({
  coverageType: z.literal('fixed_amount'),
  amountHnl: amountHnlSchema,
  beneficiaryName: nameSchema,
  purchaserName: nameSchema,
  purchaserPhone: purchaserPhoneSchema,
  dedication: dedicationSchema,
  paymentMethod: paymentMethodSchema,
});

export const issueGiftCertificateSchema = z.discriminatedUnion('coverageType', [
  treatmentGiftCertificateSchema,
  fixedAmountGiftCertificateSchema,
]);

export const redeemGiftCertificateSchema = z.strictObject({
  patientId: z.string().uuid(),
  treatmentId: z.number().int().positive(),
  doctorId: z.string().uuid(),
});

export const cancelGiftCertificateSchema = z.strictObject({
  reason: z.string().trim().min(3).max(240),
});

export type IssueGiftCertificateInput = z.infer<typeof issueGiftCertificateSchema>;
export type RedeemGiftCertificateInput = z.infer<typeof redeemGiftCertificateSchema>;
export type CancelGiftCertificateInput = z.infer<typeof cancelGiftCertificateSchema>;
