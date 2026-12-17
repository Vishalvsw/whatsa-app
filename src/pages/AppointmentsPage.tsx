import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Calendar as CalendarIcon, Clock, Plus, RefreshCw, Save, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../lib/api';
import type {
  AppointmentAvailability,
  AppointmentItem,
  AppointmentListResponse,
  AvailableSlotsResponse,
} from '../types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export function AppointmentsPage() {
  const qc = useQueryClient();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  // Create Booking Modal
  const [bookOpen, setBookOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [apptType, setApptType] = useState<'DEMO' | 'CONSULTATION' | 'SITE_VISIT'>('DEMO');
  const [purpose, setPurpose] = useState('');
  const [selectedSlotTime, setSelectedSlotTime] = useState('');
  const [staffName, setStaffName] = useState('Rahul Sharma');

  // Reschedule / Cancel Dialogs
  const [rescheduleTarget, setRescheduleTarget] = useState<AppointmentItem | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState(todayStr);
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');

  const [cancelTarget, setCancelTarget] = useState<AppointmentItem | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Weekly Availability Editor
  const [availDays, setAvailDays] = useState<AppointmentAvailability[]>([]);

  const appointmentsQuery = useQuery({
    queryKey: ['appointments', statusFilter, typeFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (typeFilter !== 'ALL') qs.set('appointment_type', typeFilter);
      return apiFetch<AppointmentListResponse>(`/api/v1/appointments?${qs.toString()}`);
    },
  });

  const slotsQuery = useQuery({
    queryKey: ['appointment-slots', selectedDate, typeFilter],
    queryFn: () => {
      const qs = new URLSearchParams({ scheduled_date: selectedDate });
      if (typeFilter !== 'ALL') qs.set('appointment_type', typeFilter);
      return apiFetch<AvailableSlotsResponse>(`/api/v1/appointments/slots?${qs.toString()}`);
    },
  });

  const availabilityQuery = useQuery({
    queryKey: ['appointment-availability'],
    queryFn: () => apiFetch<AppointmentAvailability[]>('/api/v1/appointments/availability'),
  });

  useEffect(() => {
    if (availabilityQuery.data) {
      setAvailDays(availabilityQuery.data);
    }
  }, [availabilityQuery.data]);

  const createBookMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<AppointmentItem>('/api/v1/appointments', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['appointment-slots'] });
      setBookOpen(false);
      setCustomerName('');
      setCustomerPhone('');
      setPurpose('');
      toast.success('Appointment booked and confirmation logged');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to book slot'),
  });

  const rescheduleMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch<AppointmentItem>(`/api/v1/appointments/${id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['appointment-slots'] });
      setRescheduleTarget(null);
      setRescheduleReason('');
      toast.success('Appointment rescheduled');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Reschedule failed'),
  });

  const cancelMut = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiFetch<AppointmentItem>(`/api/v1/appointments/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['appointment-slots'] });
      setCancelTarget(null);
      setCancelReason('');
      toast.success('Appointment cancelled and slot freed');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Cancel failed'),
  });

  const reminderMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch<AppointmentItem>(`/api/v1/appointments/${id}/reminder`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      toast.success('WhatsApp booking reminder triggered');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Reminder failed'),
  });

  const saveAvailMut = useMutation({
    mutationFn: (days: AppointmentAvailability[]) =>
      apiFetch<AppointmentAvailability[]>('/api/v1/appointments/availability', {
        method: 'PUT',
        body: JSON.stringify({ days }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointment-availability'] });
      qc.invalidateQueries({ queryKey: ['appointment-slots'] });
      toast.success('Weekly appointment availability updated');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to update availability'),
  });

  function openBookModal(prefillStart?: string) {
    const firstOpenSlot = slotsQuery.data?.slots.find((s) => s.is_available)?.start_time || '10:00';
    setSelectedSlotTime(prefillStart || firstOpenSlot);
    setBookOpen(true);
  }

  function handleBookSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !customerPhone.trim() || !selectedSlotTime) {
      toast.error('Customer name, phone, and time slot are required');
      return;
    }
    createBookMut.mutate({
      customer_name: customerName.trim(),
      customer_phone: customerPhone.trim(),
      appointment_type: apptType,
      purpose: purpose.trim(),
      scheduled_date: selectedDate,
      start_time: selectedSlotTime,
      assigned_staff_name: staffName.trim() || 'Rahul Sharma',
      booking_source: 'DASHBOARD',
    });
  }

  const appointments = appointmentsQuery.data?.items || [];
  const slots = slotsQuery.data?.slots || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Appointments, Demos &amp; Site Visits
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Manage real-time booking slots with double-booking prevention, reminders, and WhatsApp self-scheduling.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => openBookModal()}
          className="bg-[#16a34a] hover:bg-[#15803d] text-white h-10 px-4 text-xs font-semibold shrink-0"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Book Appointment
        </Button>
      </div>

      <Tabs defaultValue="calendar" className="space-y-5">
        <TabsList>
          <TabsTrigger value="calendar" className="text-xs">
            Calendar &amp; Appointments
          </TabsTrigger>
          <TabsTrigger value="availability" className="text-xs">
            Availability &amp; Slot Settings
          </TabsTrigger>
        </TabsList>

        <TabsContent value="calendar" className="space-y-5">
          {/* Calendar Slot Explorer */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-emerald-600" />
                <h2 className="font-display text-sm font-semibold text-slate-900">
                  Live Slot Availability ({selectedDate})
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value || todayStr)}
                  aria-label="Inspect slots for date"
                  className="px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>

            {slotsQuery.isLoading ? (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <Skeleton key={i} className="h-12 rounded-lg" />
                ))}
              </div>
            ) : slots.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 bg-slate-50 rounded-lg">
                No slots configured for this day. Enable this weekday under Availability Settings.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                {slots.map((slot) => (
                  <button
                    key={slot.start_time}
                    type="button"
                    disabled={!slot.is_available}
                    onClick={() => openBookModal(slot.start_time)}
                    className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                      slot.is_available
                        ? 'border-slate-200 bg-white hover:border-emerald-600 hover:bg-emerald-50/40 cursor-pointer'
                        : 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <div className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {slot.start_time}
                    </div>
                    <div
                      className={`text-[10px] font-medium ${
                        slot.is_available ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {slot.is_available ? `${slot.remaining_capacity} open` : 'Booked'}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Appointment List Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter appointment status"
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
            >
              <option value="ALL">Status: All</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="RESCHEDULED">Rescheduled</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter appointment type"
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white"
            >
              <option value="ALL">Type: All</option>
              <option value="DEMO">Demo</option>
              <option value="CONSULTATION">Consultation</option>
              <option value="SITE_VISIT">Site Visit</option>
            </select>
          </div>

          {/* Appointments Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {appointmentsQuery.isLoading ? (
              <div className="p-5 space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : appointments.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                <div className="text-sm font-medium text-slate-900">No appointments scheduled</div>
                <p className="text-xs text-slate-500">
                  Book a Demo, Consultation, or Site Visit above or let customers self-book via WhatsApp.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Customer</th>
                      <th className="py-2.5 px-4">Type · Purpose</th>
                      <th className="py-2.5 px-4">Date &amp; Time</th>
                      <th className="py-2.5 px-4">Staff · Source</th>
                      <th className="py-2.5 px-4">Status</th>
                      <th className="py-2.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {appointments.map((apt) => (
                      <tr key={apt.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{apt.customer_name}</div>
                          <div className="font-mono text-xs text-slate-500 tabular-nums">
                            {apt.customer_phone}
                          </div>
                        </td>
                        <td className="py-3 px-4 max-w-xs">
                          <div className="text-xs font-semibold text-slate-800">
                            {apt.appointment_type.replace('_', ' ')}
                          </div>
                          <div className="text-xs text-slate-500 line-clamp-1">{apt.purpose || '—'}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{apt.scheduled_date}</div>
                          <div className="text-slate-500">
                            {apt.start_time} – {apt.end_time}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div>{apt.assigned_staff_name || 'Unassigned'}</div>
                          <div className="text-[11px] text-slate-400">
                            {apt.booking_source}
                            {apt.reminder_sent_at ? ' · Reminder Sent' : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">
                          <span
                            className={
                              apt.status === 'CONFIRMED'
                                ? 'text-emerald-700'
                                : apt.status === 'RESCHEDULED'
                                  ? 'text-amber-700'
                                  : apt.status === 'CANCELLED'
                                    ? 'text-red-600'
                                    : 'text-slate-700'
                            }
                          >
                            {apt.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                          {apt.status !== 'CANCELLED' && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={reminderMut.isPending}
                                onClick={() => reminderMut.mutate(apt.id)}
                                className="h-7 px-2 text-[11px]"
                                title="Send booking reminder"
                              >
                                <Bell className="w-3 h-3 mr-1" />
                                Remind
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setRescheduleTarget(apt);
                                  setRescheduleDate(apt.scheduled_date);
                                  setRescheduleTime(apt.start_time);
                                }}
                                className="h-7 px-2 text-[11px]"
                              >
                                <RefreshCw className="w-3 h-3 mr-1" />
                                Reschedule
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setCancelTarget(apt)}
                                className="h-7 px-2 text-[11px] text-red-600 hover:text-red-700"
                              >
                                <XCircle className="w-3 h-3 mr-1" />
                                Cancel
                              </Button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="availability">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Weekly Booking Availability &amp; Duration
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Defines available time windows, slot duration, buffer, and capacity per slot to prevent double bookings.
                </p>
              </div>
              <Button
                type="button"
                disabled={saveAvailMut.isPending || availDays.length === 0}
                onClick={() => saveAvailMut.mutate(availDays)}
                className="bg-[#16a34a] hover:bg-[#15803d] text-white h-9 text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5 mr-1.5" />
                {saveAvailMut.isPending ? 'Saving...' : 'Save Availability'}
              </Button>
            </div>

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {availDays.map((day, idx) => (
                <div
                  key={day.id || idx}
                  className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs bg-white"
                >
                  <label className="inline-flex items-center gap-2 min-w-[120px] font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={day.is_active}
                      onChange={(e) =>
                        setAvailDays((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, is_active: e.target.checked } : d))
                        )
                      }
                      className="accent-emerald-600"
                    />
                    <span>{WEEKDAY_NAMES[day.day_of_week] || `Day ${day.day_of_week}`}</span>
                  </label>

                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                    <input
                      type="time"
                      disabled={!day.is_active}
                      value={day.start_time}
                      onChange={(e) =>
                        setAvailDays((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, start_time: e.target.value } : d))
                        )
                      }
                      className="border border-slate-200 rounded px-2 py-1 text-xs disabled:opacity-40"
                    />
                    <span className="text-slate-400">to</span>
                    <input
                      type="time"
                      disabled={!day.is_active}
                      value={day.end_time}
                      onChange={(e) =>
                        setAvailDays((prev) =>
                          prev.map((d, i) => (i === idx ? { ...d, end_time: e.target.value } : d))
                        )
                      }
                      className="border border-slate-200 rounded px-2 py-1 text-xs disabled:opacity-40"
                    />
                    <select
                      disabled={!day.is_active}
                      value={day.slot_duration_minutes}
                      onChange={(e) =>
                        setAvailDays((prev) =>
                          prev.map((d, i) =>
                            i === idx ? { ...d, slot_duration_minutes: Number(e.target.value) } : d
                          )
                        )
                      }
                      className="border border-slate-200 rounded px-2 py-1 text-xs bg-white disabled:opacity-40"
                    >
                      <option value={15}>15 min slot</option>
                      <option value={30}>30 min slot</option>
                      <option value={45}>45 min slot</option>
                      <option value={60}>60 min slot</option>
                    </select>
                    <Input
                      type="number"
                      min={1}
                      max={20}
                      disabled={!day.is_active}
                      value={day.max_bookings_per_slot}
                      onChange={(e) =>
                        setAvailDays((prev) =>
                          prev.map((d, i) =>
                            i === idx ? { ...d, max_bookings_per_slot: Number(e.target.value) || 1 } : d
                          )
                        )
                      }
                      className="w-16 h-7 text-xs font-mono"
                      title="Max bookings per slot"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Book Appointment Modal */}
      <Dialog open={bookOpen} onOpenChange={setBookOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-base">Book Demo / Consultation / Visit</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Confirms slot availability against {selectedDate} and prevents double bookings.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBookSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name</label>
                <Input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Aarav Verma"
                  className="h-9 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">WhatsApp Phone</label>
                <Input
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 98450 11223"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Type</label>
                <select
                  value={apptType}
                  onChange={(e) =>
                    setApptType(e.target.value as 'DEMO' | 'CONSULTATION' | 'SITE_VISIT')
                  }
                  className="w-full h-9 px-2 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="DEMO">Demo</option>
                  <option value="CONSULTATION">Consultation</option>
                  <option value="SITE_VISIT">Site Visit</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full h-9 px-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={selectedSlotTime}
                  onChange={(e) => setSelectedSlotTime(e.target.value)}
                  className="w-full h-9 px-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Purpose / Notes</label>
              <Input
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="Product walkthrough & pricing quote"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Staff</label>
              <Input
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBookOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createBookMut.isPending}
                className="bg-[#16a34a] hover:bg-[#15803d] text-white"
              >
                {createBookMut.isPending ? 'Booking...' : 'Confirm Booking'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reschedule Dialog */}
      <Dialog open={Boolean(rescheduleTarget)} onOpenChange={(o) => !o && setRescheduleTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-base">Reschedule Appointment</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update date and time for {rescheduleTarget?.customer_name}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">New Date</label>
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full h-9 px-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">New Time</label>
                <input
                  type="time"
                  value={rescheduleTime}
                  onChange={(e) => setRescheduleTime(e.target.value)}
                  className="w-full h-9 px-2 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason (optional)</label>
              <Input
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="Customer requested afternoon slot"
                className="h-9 text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRescheduleTarget(null)}>
              Close
            </Button>
            <Button
              type="button"
              disabled={rescheduleMut.isPending}
              onClick={() =>
                rescheduleTarget &&
                rescheduleMut.mutate({
                  id: rescheduleTarget.id,
                  payload: {
                    scheduled_date: rescheduleDate,
                    start_time: rescheduleTime,
                    reason: rescheduleReason,
                  },
                })
              }
              className="bg-[#16a34a] hover:bg-[#15803d] text-white"
            >
              {rescheduleMut.isPending ? 'Saving...' : 'Confirm Reschedule'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Confirmation Dialog */}
      <Dialog open={Boolean(cancelTarget)} onOpenChange={(o) => !o && setCancelTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-base">Cancel Appointment</DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cancel {cancelTarget?.customer_name}&rsquo;s slot on {cancelTarget?.scheduled_date} at{' '}
              {cancelTarget?.start_time}?
            </DialogDescription>
          </DialogHeader>
          <Input
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Cancellation reason (optional)"
            className="h-9 text-xs"
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
              Keep Booking
            </Button>
            <Button
              type="button"
              disabled={cancelMut.isPending}
              onClick={() =>
                cancelTarget &&
                cancelMut.mutate({ id: cancelTarget.id, reason: cancelReason })
              }
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {cancelMut.isPending ? 'Cancelling...' : 'Cancel Appointment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
