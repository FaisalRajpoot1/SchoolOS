import { Router } from 'express';
import { UserRole } from '@prisma/client';
import { authenticate, authorize } from '@/middlewares/auth.middleware';
import { validate } from '@/middlewares/validate.middleware';
import { meetingsController } from './meetings.controller';
import { bookSlotSchema, createSlotSchema, slotIdParamSchema } from './meetings.validation';

const router = Router();

router.use(authenticate);

// Teacher: open and manage their own slots.
router.post(
  '/slots',
  authorize(UserRole.TEACHER),
  validate({ body: createSlotSchema }),
  meetingsController.createSlot,
);
router.get('/slots', authorize(UserRole.TEACHER), meetingsController.mySlots);
router.delete(
  '/slots/:id',
  authorize(UserRole.TEACHER),
  validate({ params: slotIdParamSchema }),
  meetingsController.cancelSlot,
);

// Parent: browse, book, and manage bookings.
router.get('/available', authorize(UserRole.PARENT), meetingsController.available);
router.get('/bookings', authorize(UserRole.PARENT), meetingsController.myBookings);
router.post(
  '/slots/:id/book',
  authorize(UserRole.PARENT),
  validate({ params: slotIdParamSchema, body: bookSlotSchema }),
  meetingsController.book,
);
router.post(
  '/slots/:id/cancel',
  authorize(UserRole.PARENT),
  validate({ params: slotIdParamSchema }),
  meetingsController.cancelBooking,
);

export const meetingRoutes = router;
