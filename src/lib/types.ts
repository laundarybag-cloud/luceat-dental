export type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "checked_in"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show";

export interface Doctor {
  id: string;
  name: string;
  specialty: string;
  avatar: string;
  room: string;
  /** Appointments completed in the current reporting period. */
  completed: number;
  utilisation: number;
  rating: number;
  online: boolean;
}

export interface Patient {
  id: string;
  name: string;
  avatar: string;
  /**
   * ISO date. Optional because patients migrated from paper often arrive
   * with a name and a phone number and nothing else. Use `ageOf` from
   * lib/age to read an age from it.
   */
  dateOfBirth?: string;
  phone: string;
}

export interface Appointment {
  id: string;
  patient: Patient;
  doctorId: string;
  /**
   * The chair the appointment occupies. Optional only because historic
   * records may not say; a new booking always picks one.
   */
  chair?: string;
  /** Display name, denormalised so lists need no second lookup. */
  service: string;
  serviceId?: string;
  start: string; // ISO, UTC
  durationMin: number;
  status: AppointmentStatus;
  isNewPatient?: boolean;
  notes?: string;
}

export interface ActivityEntry {
  id: string;
  kind: "booked" | "paid" | "record" | "cancelled" | "ai";
  actor: string;
  avatar?: string;
  summary: string;
  detail?: string;
  /**
   * Money involved, where the entry is a payment. Kept as a number rather
   * than baked into `detail`, so it follows the clinic's currency instead
   * of being stuck in whatever the fixture was written in.
   */
  amount?: number;
  at: string; // ISO
}


export interface ServicePopularity {
  id: string;
  name: string;
  image: string;
  bookings: number;
  revenue: number;
  share: number;
  trend: number;
}
