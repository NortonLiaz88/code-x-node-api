import {
  asDate,
  daysInARow,
  daysInMonthOf,
  fromDate,
  monthRange,
  studyDayOf,
} from './study-day';

describe('studyDayOf', () => {
  it('uses the date in São Paulo, not in UTC', () => {
    // 23:30 on 9 March in São Paulo is already 10 March in UTC.
    expect(studyDayOf(new Date('2027-03-10T02:30:00Z'))).toBe('2027-03-09');
    // Midnight in São Paulo (03:00 UTC) starts the next day.
    expect(studyDayOf(new Date('2027-03-10T02:59:59Z'))).toBe('2027-03-09');
    expect(studyDayOf(new Date('2027-03-10T03:00:00Z'))).toBe('2027-03-10');
  });

  it('keeps the last evening of a month in that month', () => {
    expect(studyDayOf(new Date('2027-02-01T01:00:00Z'))).toBe('2027-01-31');
    expect(studyDayOf(new Date('2027-01-01T02:00:00Z'))).toBe('2026-12-31');
  });

  it('survives the trip through a DATE column', () => {
    expect(fromDate(asDate('2027-03-09'))).toBe('2027-03-09');
  });
});

describe('daysInMonthOf', () => {
  const days = ['2027-01-30', '2027-01-31', '2027-02-01', '2026-02-01'];

  it('counts only the days of the current month and year', () => {
    expect(daysInMonthOf(days, '2027-01-31')).toBe(2);
    expect(daysInMonthOf(days, '2027-02-01')).toBe(1);
  });

  it('starts a new month at zero', () => {
    expect(daysInMonthOf(days, '2027-03-01')).toBe(0);
  });
});

describe('monthRange', () => {
  it('goes from the first day to the first day of the next month', () => {
    expect(monthRange(2027, 12).map(fromDate)).toEqual([
      '2027-12-01',
      '2028-01-01',
    ]);
  });
});

describe('daysInARow', () => {
  it('counts back from today', () => {
    const days = ['2027-02-27', '2027-02-28', '2027-03-01'];
    expect(daysInARow(days, '2027-03-01')).toBe(3);
  });

  it('is not broken by a day that has only just begun', () => {
    expect(daysInARow(['2027-03-08', '2027-03-09'], '2027-03-10')).toBe(2);
  });

  it('stops at a day without study', () => {
    expect(daysInARow(['2027-03-06', '2027-03-08'], '2027-03-08')).toBe(1);
    expect(daysInARow(['2027-03-06'], '2027-03-08')).toBe(0);
    expect(daysInARow([], '2027-03-08')).toBe(0);
  });
});
