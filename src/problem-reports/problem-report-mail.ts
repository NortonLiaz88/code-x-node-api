import { Mail } from 'src/password-reset/mailer';
import { ProblemReportRow } from './problem-reports.store';

const KINDS: Record<string, string> = {
  app_broken: 'The app stopped or does not work',
  lesson_error: 'A lesson has a mistake',
  unclear: 'The student did not understand what to do',
  other: 'Another problem',
};

const lessonOf = (report: ProblemReportRow): string => {
  if (!report.lessonReferenceId) return 'none';
  const record = report.lessonRecordId
    ? `${report.lessonRecordId}, version ${report.lessonVersion ?? 'unknown'}`
    : 'no record';
  return `${record} (lesson id ${report.lessonReferenceId})`;
};

/**
 * The email that tells whoever runs CodeXLogi about a report. It says nothing of
 * who sent it: the number finds the report, and the account, at
 * GET /admin/problem-reports. The subject is made of the number and the kind
 * alone, and the student's words go in the plain text body only: nothing a
 * student typed reaches a header, and there is no HTML to write into.
 */
export const problemReportMail = (
  to: string,
  report: ProblemReportRow,
  lastOfTheDay = false,
): Mail => ({
  to,
  subject: `CodeXLogi problem report #${report.id}: ${report.kind}`,
  text: [
    `Problem report #${report.id}`,
    `Sent: ${report.createdAt.toISOString()}`,
    `Kind: ${KINDS[report.kind] ?? report.kind}`,
    `Screen: ${report.screen}`,
    `Lesson: ${lessonOf(report)}`,
    `App version: ${report.appVersion ?? 'not sent'}`,
    `Android version: ${report.androidVersion ?? 'not sent'}`,
    `Phone: ${report.deviceModel ?? 'not sent'}`,
    '',
    report.text ? 'What the student wrote:' : 'The student wrote nothing.',
    ...(report.text ? [report.text] : []),
    '',
    'To see whose it is, or to mark it as done: GET /admin/problem-reports.',
    ...(lastOfTheDay
      ? [
          '',
          'This is the last email about reports today. New reports are saved, and are in the same list.',
        ]
      : []),
  ].join('\n'),
});
