// Students are in Brazil: a study day starts and ends at midnight there,
// wherever the server runs.
export const STUDY_TIME_ZONE = 'America/Sao_Paulo';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: STUDY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The study day an instant falls on, as YYYY-MM-DD. */
export const studyDayOf = (instant: Date): string => dayFormat.format(instant);

const clockFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: STUDY_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

// How far the clock there is from UTC at an instant, in milliseconds.
const offsetAt = (instant: Date): number => {
  const part = Object.fromEntries(
    clockFormat.formatToParts(instant).map(({ type, value }) => [type, +value]),
  );
  const there = Date.UTC(
    part.year,
    part.month - 1,
    part.day,
    part.hour,
    part.minute,
    part.second,
  );
  return there - Math.floor(instant.getTime() / 1000) * 1000;
};

/** The instant the study day of `instant` began: midnight in São Paulo. */
export const startOfStudyDay = (instant: Date): Date => {
  const midnight = asDate(studyDayOf(instant)).getTime();
  // The offset is read again at the result, for a day when the clock changed.
  const guess = new Date(midnight - offsetAt(instant));
  return new Date(midnight - offsetAt(guess));
};

/** A study day as the value of a DATE column (midnight UTC). */
export const asDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

export const fromDate = (date: Date): string => date.toISOString().slice(0, 10);

const dayBefore = (day: string): string =>
  fromDate(new Date(asDate(day).getTime() - 24 * 60 * 60 * 1000));

/** How many of the days are in the same month as `today`. */
export const daysInMonthOf = (days: string[], today: string): number =>
  days.filter((day) => day.slice(0, 7) === today.slice(0, 7)).length;

/** The first day of a month and of the next one, for a range query. */
export const monthRange = (year: number, month: number): [Date, Date] => [
  new Date(Date.UTC(year, month - 1, 1)),
  new Date(Date.UTC(year, month, 1)),
];

/**
 * Study days in a row up to today. A day with nothing studied yet doesn't
 * break the run: it then ends yesterday.
 */
export const daysInARow = (days: string[], today: string): number => {
  const studied = new Set(days);
  let day = studied.has(today) ? today : dayBefore(today);
  let run = 0;
  while (studied.has(day)) {
    run += 1;
    day = dayBefore(day);
  }
  return run;
};
