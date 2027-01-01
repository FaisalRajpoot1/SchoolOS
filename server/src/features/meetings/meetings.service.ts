import { type UserRole, Prisma } from '@prisma/client';
import { prisma } from '@/db/prisma';
import { ApiError } from '@/utils/ApiError';
import { notificationsService } from '@/features/notifications/notifications.service';
import type { BookSlotInput, CreateSlotInput } from './meetings.validation';

type Actor = { id: string; role: UserRole };

const slotSelect = {
  id: true,
  startsAt: true,
  durationMinutes: true,
  status: true,
  note: true,
  teacherUser: { select: { id: true, firstName: true, lastName: true } },
  bookedByParent: { select: { id: true, firstName: true, lastName: true } },
  student: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.MeetingSlotSelect;

const toView = (slot: Prisma.MeetingSlotGetPayload<{ select: typeof slotSelect }>) => ({
  id: slot.id,
  startsAt: slot.startsAt,
  durationMinutes: slot.durationMinutes,
  status: slot.status,
  note: slot.note,
  teacherName: `${slot.teacherUser.firstName} ${slot.teacherUser.lastName}`,
  bookedByName: slot.bookedByParent
    ? `${slot.bookedByParent.firstName} ${slot.bookedByParent.lastName}`
    : null,
  student: slot.student ? { id: slot.student.id, name: `${slot.student.firstName} ${slot.student.lastName}` } : null,
});

/** Teacher User ids who teach any of the parent's children (via class-teacher or timetable). */
const teacherUserIdsForParent = async (schoolId: string, parentUserId: string): Promise<string[]> => {
  const parent = await prisma.parent.findFirst({
    where: { userId: parentUserId, schoolId },
    select: { children: { select: { student: { select: { sectionId: true } } } } },
  });
  if (!parent) return [];
  const sectionIds = [
    ...new Set(parent.children.map((c) => c.student.sectionId).filter((s): s is string => !!s)),
  ];
  if (sectionIds.length === 0) return [];

  const [sections, slots] = await Promise.all([
    prisma.section.findMany({
      where: { id: { in: sectionIds }, class: { schoolId } },
      select: { classTeacherId: true },
    }),
    prisma.timetableSlot.findMany({
      where: { schoolId, sectionId: { in: sectionIds }, teacherId: { not: null } },
      select: { teacherId: true },
      distinct: ['teacherId'],
    }),
  ]);
  const teacherIds = [
    ...new Set(
      [...sections.map((s) => s.classTeacherId), ...slots.map((s) => s.teacherId)].filter(
        (t): t is string => !!t,
      ),
    ),
  ];
  if (teacherIds.length === 0) return [];

  const teachers = await prisma.teacher.findMany({
    where: { id: { in: teacherIds }, schoolId, userId: { not: null } },
    select: { userId: true },
  });
  return teachers.map((t) => t.userId as string);
};

export const meetingsService = {
  /** Teacher opens a meeting slot. */
  async createSlot(schoolId: string, actor: Actor, input: CreateSlotInput) {
    if (actor.role !== 'TEACHER') throw ApiError.forbidden('Only teachers can open meeting slots');
    if (input.startsAt.getTime() <= Date.now()) {
      throw ApiError.badRequest('The slot must start in the future');
    }
    const slot = await prisma.meetingSlot.create({
      data: {
        schoolId,
        teacherUserId: actor.id,
        startsAt: input.startsAt,
        durationMinutes: input.durationMinutes,
        note: input.note ?? null,
      },
      select: slotSelect,
    });
    return toView(slot);
  },

  /** The teacher's own slots (open, booked, cancelled), soonest first. */
  async mySlots(schoolId: string, actor: Actor) {
    const slots = await prisma.meetingSlot.findMany({
      where: { schoolId, teacherUserId: actor.id },
      orderBy: { startsAt: 'asc' },
      select: slotSelect,
    });
    return slots.map(toView);
  },

  /** Teacher cancels one of their slots; notifies the parent if it was booked. */
  async cancelSlot(schoolId: string, actor: Actor, slotId: string) {
    const slot = await prisma.meetingSlot.findFirst({
      where: { id: slotId, schoolId, teacherUserId: actor.id },
      select: { id: true, status: true, bookedByParentUserId: true },
    });
    if (!slot) throw ApiError.notFound('Meeting slot not found');

    const updated = await prisma.meetingSlot.update({
      where: { id: slot.id },
      data: { status: 'CANCELLED' },
      select: slotSelect,
    });
    if (slot.status === 'BOOKED' && slot.bookedByParentUserId) {
      await this.notify(schoolId, slot.bookedByParentUserId, 'A meeting was cancelled by the teacher');
    }
    return toView(updated);
  },

  /** Open, upcoming slots offered by the parent's children's teachers. */
  async available(schoolId: string, actor: Actor) {
    const teacherUserIds = await teacherUserIdsForParent(schoolId, actor.id);
    if (teacherUserIds.length === 0) return [];
    const slots = await prisma.meetingSlot.findMany({
      where: {
        schoolId,
        status: 'OPEN',
        startsAt: { gte: new Date() },
        teacherUserId: { in: teacherUserIds },
      },
      orderBy: { startsAt: 'asc' },
      select: slotSelect,
    });
    return slots.map(toView);
  },

  /** Parent books an open slot (atomically), optionally naming their child. */
  async book(schoolId: string, actor: Actor, slotId: string, input: BookSlotInput) {
    if (input.studentId) {
      const link = await prisma.parentStudent.findFirst({
        where: { studentId: input.studentId, parent: { userId: actor.id, schoolId } },
        select: { id: true },
      });
      if (!link) throw ApiError.badRequest('That student is not one of your children');
    }

    // Only slots offered by a teacher who teaches one of this parent's children
    // are bookable — the same scope `available` surfaces.
    const teacherUserIds = await teacherUserIdsForParent(schoolId, actor.id);

    // Atomic claim: only an OPEN slot flips to BOOKED, so two parents can't
    // both win the same slot.
    const claimed = await prisma.meetingSlot.updateMany({
      where: {
        id: slotId,
        schoolId,
        status: 'OPEN',
        startsAt: { gte: new Date() },
        teacherUserId: { in: teacherUserIds },
      },
      data: {
        status: 'BOOKED',
        bookedByParentUserId: actor.id,
        studentId: input.studentId ?? null,
        note: input.note ?? null,
      },
    });
    if (claimed.count !== 1) {
      throw ApiError.conflict('That slot is no longer available');
    }

    const slot = await prisma.meetingSlot.findFirst({ where: { id: slotId, schoolId }, select: slotSelect });
    if (slot) await this.notify(schoolId, slot.teacherUser.id, 'A parent booked a meeting slot');
    return slot ? toView(slot) : null;
  },

  /** Parent cancels their own booking; the slot reopens. */
  async cancelBooking(schoolId: string, actor: Actor, slotId: string) {
    const slot = await prisma.meetingSlot.findFirst({
      where: { id: slotId, schoolId, bookedByParentUserId: actor.id, status: 'BOOKED' },
      select: { id: true, teacherUserId: true },
    });
    if (!slot) throw ApiError.notFound('Booking not found');

    const updated = await prisma.meetingSlot.update({
      where: { id: slot.id },
      data: { status: 'OPEN', bookedByParentUserId: null, studentId: null, note: null },
      select: slotSelect,
    });
    await this.notify(schoolId, slot.teacherUserId, 'A parent cancelled a meeting booking');
    return toView(updated);
  },

  /** The parent's own bookings, soonest first. */
  async myBookings(schoolId: string, actor: Actor) {
    const slots = await prisma.meetingSlot.findMany({
      where: { schoolId, bookedByParentUserId: actor.id, status: 'BOOKED' },
      orderBy: { startsAt: 'asc' },
      select: slotSelect,
    });
    return slots.map(toView);
  },

  /** Best-effort in-app notification (never blocks the booking action). */
  async notify(schoolId: string, userId: string, title: string): Promise<void> {
    try {
      await notificationsService.notifyUsers(schoolId, [userId], {
        type: 'GENERAL',
        title,
        link: '/meetings',
      });
    } catch {
      // best-effort
    }
  },
};
