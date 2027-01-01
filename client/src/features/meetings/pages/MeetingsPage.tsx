import { useState } from 'react';
import { useAuth } from '@/features/auth/useAuth';
import { usePortalMe } from '@/features/portal/usePortal';
import {
  useAvailableSlots,
  useBookSlot,
  useCancelBooking,
  useCancelSlot,
  useCreateSlot,
  useMyBookings,
  useMySlots,
} from '../useMeetings';
import type { MeetingSlot, MeetingSlotStatus } from '../meetings.types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Select } from '@/components/ui/Select';
import { TextField } from '@/components/ui/TextField';
import { Spinner } from '@/components/ui/Spinner';
import { getApiErrorMessage } from '@/lib/apiError';
import { toast } from '@/lib/toast';

const statusBadge: Record<MeetingSlotStatus, string> = {
  OPEN: 'bg-blue-50 text-blue-700',
  BOOKED: 'bg-green-50 text-green-700',
  CANCELLED: 'bg-slate-100 text-slate-500',
};

const when = (iso: string): string => new Date(iso).toLocaleString();

function TeacherView() {
  const slots = useMySlots(true);
  const create = useCreateSlot();
  const cancel = useCancelSlot();
  const [startsAt, setStartsAt] = useState('');
  const [duration, setDuration] = useState('15');
  const [note, setNote] = useState('');

  const open = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!startsAt) {
      toast.error('Pick a date and time');
      return;
    }
    create.mutate(
      { startsAt: new Date(startsAt).toISOString(), durationMinutes: Number(duration) || 15, note: note.trim() || undefined },
      {
        onSuccess: () => {
          toast.success('Slot opened');
          setStartsAt('');
          setNote('');
        },
        onError: (err) => toast.error(getApiErrorMessage(err, 'Could not open the slot')),
      },
    );
  };

  return (
    <div className="space-y-6">
      <Card className="space-y-3">
        <h2 className="font-semibold">Open a meeting slot</h2>
        <form onSubmit={open} className="flex flex-wrap items-end gap-3">
          <div className="w-56">
            <label className="mb-1 block text-sm font-medium text-slate-700">Date &amp; time</label>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
            />
          </div>
          <div className="w-28">
            <label className="mb-1 block text-sm font-medium text-slate-700">Minutes</label>
            <input
              type="number"
              min={5}
              max={240}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-500"
            />
          </div>
          <div className="flex-1 min-w-48">
            <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button type="submit" isLoading={create.isPending}>Open slot</Button>
        </form>
      </Card>

      <Card className="p-0">
        <h2 className="border-b border-slate-100 px-6 py-3 font-semibold">My slots</h2>
        <SlotList
          query={slots}
          empty="You haven't opened any slots yet."
          renderMeta={(s) => (
            <>
              {s.status === 'BOOKED' && s.bookedByName
                ? `Booked by ${s.bookedByName}${s.student ? ` · ${s.student.name}` : ''}`
                : s.note ?? ''}
            </>
          )}
          action={(s) =>
            s.status !== 'CANCELLED' ? (
              <Button
                variant="danger"
                className="py-1"
                isLoading={cancel.isPending && cancel.variables === s.id}
                onClick={() =>
                  cancel.mutate(s.id, {
                    onSuccess: () => toast.success('Slot cancelled'),
                    onError: (err) => toast.error(getApiErrorMessage(err)),
                  })
                }
              >
                Cancel
              </Button>
            ) : null
          }
        />
      </Card>
    </div>
  );
}

function ParentView() {
  const me = usePortalMe();
  const available = useAvailableSlots(true);
  const bookings = useMyBookings(true);
  const book = useBookSlot();
  const cancel = useCancelBooking();
  const [childId, setChildId] = useState('');
  const [note, setNote] = useState('');

  const doBook = (slot: MeetingSlot): void => {
    book.mutate(
      { id: slot.id, payload: { studentId: childId || undefined, note: note.trim() || undefined } },
      {
        onSuccess: () => toast.success('Meeting booked'),
        onError: (err) => toast.error(getApiErrorMessage(err, 'Could not book the slot')),
      },
    );
  };

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-end gap-3">
        <div className="w-64">
          <Select label="Booking about (optional)" value={childId} onChange={(e) => setChildId(e.target.value)}>
            <option value="">No specific child</option>
            {me.data?.children.map((c) => (
              <option key={c.id} value={c.id}>{c.firstName} {c.lastName}</option>
            ))}
          </Select>
        </div>
        <div className="flex-1 min-w-48">
          <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </Card>

      <Card className="p-0">
        <h2 className="border-b border-slate-100 px-6 py-3 font-semibold">Available slots</h2>
        <SlotList
          query={available}
          empty="No open slots from your children's teachers right now."
          renderMeta={(s) => <>{s.teacherName}{s.note ? ` · ${s.note}` : ''}</>}
          action={(s) => (
            <Button
              className="py-1"
              isLoading={book.isPending && book.variables?.id === s.id}
              onClick={() => doBook(s)}
            >
              Book
            </Button>
          )}
        />
      </Card>

      <Card className="p-0">
        <h2 className="border-b border-slate-100 px-6 py-3 font-semibold">My bookings</h2>
        <SlotList
          query={bookings}
          empty="You have no booked meetings."
          renderMeta={(s) => <>{s.teacherName}{s.student ? ` · ${s.student.name}` : ''}</>}
          action={(s) => (
            <Button
              variant="danger"
              className="py-1"
              isLoading={cancel.isPending && cancel.variables === s.id}
              onClick={() =>
                cancel.mutate(s.id, {
                  onSuccess: () => toast.success('Booking cancelled'),
                  onError: (err) => toast.error(getApiErrorMessage(err)),
                })
              }
            >
              Cancel
            </Button>
          )}
        />
      </Card>
    </div>
  );
}

function SlotList({
  query,
  empty,
  renderMeta,
  action,
}: {
  query: { isLoading: boolean; isError: boolean; error: unknown; data?: MeetingSlot[] };
  empty: string;
  renderMeta: (slot: MeetingSlot) => React.ReactNode;
  action: (slot: MeetingSlot) => React.ReactNode;
}) {
  if (query.isLoading) return <div className="p-6"><Spinner /></div>;
  if (query.isError) return <p className="p-6 text-sm text-red-600">{getApiErrorMessage(query.error)}</p>;
  if (!query.data || query.data.length === 0) return <p className="p-6 text-sm text-slate-500">{empty}</p>;

  return (
    <ul className="divide-y divide-slate-100">
      {query.data.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 px-6 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {when(s.startsAt)} <span className="text-slate-400">· {s.durationMinutes} min</span>
            </p>
            <p className="truncate text-xs text-slate-500">{renderMeta(s)}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge[s.status]}`}>
              {s.status}
            </span>
            {action(s)}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MeetingsPage() {
  const { user } = useAuth();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Meetings</h1>
        <p className="text-slate-500">Parent-teacher meeting slots.</p>
      </div>
      {user?.role === 'TEACHER' ? (
        <TeacherView />
      ) : user?.role === 'PARENT' ? (
        <ParentView />
      ) : (
        <Card><p className="text-sm text-slate-500">Meetings are for parents and teachers.</p></Card>
      )}
    </div>
  );
}
