export type MeetingSlotStatus = 'OPEN' | 'BOOKED' | 'CANCELLED';

export interface MeetingSlot {
  id: string;
  startsAt: string;
  durationMinutes: number;
  status: MeetingSlotStatus;
  note: string | null;
  teacherName: string;
  bookedByName: string | null;
  student: { id: string; name: string } | null;
}

export interface CreateSlotPayload {
  startsAt: string;
  durationMinutes: number;
  note?: string;
}

export interface BookSlotPayload {
  studentId?: string;
  note?: string;
}
