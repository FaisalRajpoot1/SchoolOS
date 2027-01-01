import { z } from 'zod';

export const createSlotSchema = z
  .object({
    startsAt: z.coerce.date(),
    durationMinutes: z.coerce.number().int().min(5).max(240).default(15),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const bookSlotSchema = z
  .object({
    studentId: z.string().uuid().optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export const slotIdParamSchema = z.object({ id: z.string().uuid() });

export type CreateSlotInput = z.infer<typeof createSlotSchema>;
export type BookSlotInput = z.infer<typeof bookSlotSchema>;
