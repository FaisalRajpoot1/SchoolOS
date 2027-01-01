import { api } from '@/lib/axios';
import type { BookSlotPayload, CreateSlotPayload, MeetingSlot } from './meetings.types';

export const meetingsApi = {
  async mySlots(): Promise<MeetingSlot[]> {
    const { data } = await api.get<{ data: MeetingSlot[] }>('/meetings/slots');
    return data.data;
  },
  async createSlot(payload: CreateSlotPayload): Promise<MeetingSlot> {
    const { data } = await api.post<{ data: { slot: MeetingSlot } }>('/meetings/slots', payload);
    return data.data.slot;
  },
  async cancelSlot(id: string): Promise<void> {
    await api.delete(`/meetings/slots/${id}`);
  },
  async available(): Promise<MeetingSlot[]> {
    const { data } = await api.get<{ data: MeetingSlot[] }>('/meetings/available');
    return data.data;
  },
  async myBookings(): Promise<MeetingSlot[]> {
    const { data } = await api.get<{ data: MeetingSlot[] }>('/meetings/bookings');
    return data.data;
  },
  async book(id: string, payload: BookSlotPayload): Promise<void> {
    await api.post(`/meetings/slots/${id}/book`, payload);
  },
  async cancelBooking(id: string): Promise<void> {
    await api.post(`/meetings/slots/${id}/cancel`);
  },
};
