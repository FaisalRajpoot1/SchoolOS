import type { Request, Response } from 'express';
import type { UserRole } from '@prisma/client';
import { asyncHandler } from '@/utils/asyncHandler';
import { requireSchoolId } from '@/utils/tenant';
import { ApiError } from '@/utils/ApiError';
import { meetingsService } from './meetings.service';

const actor = (req: Request): { id: string; role: UserRole } => {
  if (!req.user) throw ApiError.unauthorized();
  return { id: req.user.id, role: req.user.role };
};

export const meetingsController = {
  createSlot: asyncHandler(async (req: Request, res: Response) => {
    const slot = await meetingsService.createSlot(requireSchoolId(req.user), actor(req), req.body);
    res.status(201).json({ success: true, data: { slot } });
  }),

  mySlots: asyncHandler(async (req: Request, res: Response) => {
    const slots = await meetingsService.mySlots(requireSchoolId(req.user), actor(req));
    res.status(200).json({ success: true, data: slots });
  }),

  cancelSlot: asyncHandler(async (req: Request, res: Response) => {
    const slot = await meetingsService.cancelSlot(
      requireSchoolId(req.user),
      actor(req),
      req.params.id as string,
    );
    res.status(200).json({ success: true, data: { slot } });
  }),

  available: asyncHandler(async (req: Request, res: Response) => {
    const slots = await meetingsService.available(requireSchoolId(req.user), actor(req));
    res.status(200).json({ success: true, data: slots });
  }),

  book: asyncHandler(async (req: Request, res: Response) => {
    const slot = await meetingsService.book(
      requireSchoolId(req.user),
      actor(req),
      req.params.id as string,
      req.body,
    );
    res.status(200).json({ success: true, data: { slot } });
  }),

  cancelBooking: asyncHandler(async (req: Request, res: Response) => {
    const slot = await meetingsService.cancelBooking(
      requireSchoolId(req.user),
      actor(req),
      req.params.id as string,
    );
    res.status(200).json({ success: true, data: { slot } });
  }),

  myBookings: asyncHandler(async (req: Request, res: Response) => {
    const slots = await meetingsService.myBookings(requireSchoolId(req.user), actor(req));
    res.status(200).json({ success: true, data: slots });
  }),
};
