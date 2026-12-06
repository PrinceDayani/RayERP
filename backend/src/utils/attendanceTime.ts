// Attendance `date` is stored as UTC midnight of the calendar day in ATTENDANCE_TZ,
// and the late cutoff is evaluated on that zone's wall clock, independent of the host TZ.
export const ATTENDANCE_TZ = process.env.ATTENDANCE_TZ || Intl.DateTimeFormat().resolvedOptions().timeZone;
const WORK_START_MINUTES = 9 * 60;
const LATE_GRACE_MINUTES = 15;
export const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const zonedFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ATTENDANCE_TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit'
});

export const zonedParts = (instant: Date) => {
  const p = Object.fromEntries(zonedFormatter.formatToParts(instant).map(part => [part.type, part.value]));
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    minuteOfDay: Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60
  };
};

export const attendanceDayOf = (instant: Date): Date => {
  const { year, month, day } = zonedParts(instant);
  return new Date(Date.UTC(year, month - 1, day));
};

export const nextDay = (day: Date): Date => new Date(day.getTime() + DAY_MS);

// Accepts 'YYYY-MM-DD' (taken as that calendar day) or any ISO instant (mapped to its day in ATTENDANCE_TZ).
export const parseAttendanceDay = (value: unknown): Date | null => {
  if (typeof value !== 'string') return null;
  if (DATE_ONLY.test(value)) {
    const day = new Date(`${value}T00:00:00.000Z`);
    return isNaN(day.getTime()) ? null : day;
  }
  const instant = new Date(value);
  return isNaN(instant.getTime()) ? null : attendanceDayOf(instant);
};

export const statusForArrival = (arrival: Date, flexibleHours: boolean): 'present' | 'late' =>
  !flexibleHours && zonedParts(arrival).minuteOfDay > WORK_START_MINUTES + LATE_GRACE_MINUTES ? 'late' : 'present';
