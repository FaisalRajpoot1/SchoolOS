import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { meetingsApi } from './meetings.api';
import type { BookSlotPayload, CreateSlotPayload } from './meetings.types';

const keys = {
  slots: ['meetings', 'slots'] as const,
  available: ['meetings', 'available'] as const,
  bookings: ['meetings', 'bookings'] as const,
};

export const useMySlots = (enabled: boolean) =>
  useQuery({ queryKey: keys.slots, queryFn: meetingsApi.mySlots, enabled });

export const useAvailableSlots = (enabled: boolean) =>
  useQuery({ queryKey: keys.available, queryFn: meetingsApi.available, enabled });

export const useMyBookings = (enabled: boolean) =>
  useQuery({ queryKey: keys.bookings, queryFn: meetingsApi.myBookings, enabled });

export const useCreateSlot = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateSlotPayload) => meetingsApi.createSlot(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.slots }),
  });
};

export const useCancelSlot = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => meetingsApi.cancelSlot(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.slots }),
  });
};

export const useBookSlot = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: BookSlotPayload }) =>
      meetingsApi.book(id, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.available });
      void qc.invalidateQueries({ queryKey: keys.bookings });
    },
  });
};

export const useCancelBooking = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => meetingsApi.cancelBooking(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.available });
      void qc.invalidateQueries({ queryKey: keys.bookings });
    },
  });
};
