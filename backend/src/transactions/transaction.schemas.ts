import { z } from 'zod';

// Decimal(19,2): maximum 17 integer digits + 2 decimal digits.
const amountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,17}(\.\d{1,2})?$/, 'Amount must contain up to 17 integer digits and 2 decimal places')
  .refine((value) => Number(value) > 0, 'Amount must be greater than zero');

const accountIdSchema = z.string().uuid();

const descriptionSchema = z.string().trim().max(255, 'Description cannot exceed 255 characters').optional();

const category = z
  .enum(['SALARY', 'OVERSEAS', 'SALES', 'SUPPLIES', 'PAYROLL', 'SERVICES', 'OTHER'])
  .optional();
export const depositSchema = z
  .object({
    accountId: accountIdSchema,
    requestId: z.string().uuid().optional(),
    amount: amountSchema,
    category,
    description: descriptionSchema,
  })
  .strict();

export const withdrawalSchema = z
  .object({
    accountId: accountIdSchema,
    requestId: z.string().uuid(),
    amount: amountSchema,
    category,
    description: descriptionSchema,
  })
  .strict();

export const transferSchema = z
  .object({
    requestId: z.string().uuid(),
    rail: z.enum(['INTERNAL', 'UPI', 'IMPS', 'NEFT', 'RTGS']).default('INTERNAL'),
    fromAccountId: accountIdSchema,
    toAccountNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{5,24}$/, 'Invalid recipient account number'),
    amount: amountSchema,
    category,
    description: descriptionSchema,
  })
  .strict();

export const historySchema = z
  .object({ page: z.coerce.number().int().min(0).max(100000).default(0), accountId: accountIdSchema })
  .strict();

export type DepositInput = z.infer<typeof depositSchema>;
export type WithdrawalInput = z.infer<typeof withdrawalSchema>;
export type TransferInput = z.infer<typeof transferSchema>;
