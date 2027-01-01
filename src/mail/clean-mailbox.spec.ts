import { readFileSync } from 'fs';
import { join } from 'path';
import {
  changedEmailToNew,
  changedEmailToOld,
  codeEmail,
} from 'src/email-change/email-change.emails';
import { Mail } from 'src/password-reset/mailer';
import { PasswordResetService } from 'src/password-reset/password-reset.service';
import { problemReportMail } from 'src/problem-reports/problem-report-mail';
import { DEFAULT_SUPPORT_EMAIL } from './support';

// deploy/clean-mailbox.py finds the emails to delete by their subjects. A
// subject that changes here and not there would be kept for ever.
describe('the clean-up of the mailbox', () => {
  const script = readFileSync(
    join(__dirname, '../../deploy/clean-mailbox.py'),
    'utf8',
  );

  it('knows the subject of every email to a student', async () => {
    const sent: Mail[] = [
      codeEmail('ana@example.com', 'nova@example.com', '482913', 15),
      changedEmailToOld('ana@example.com', 'nova@example.com', 'a@b.c'),
      changedEmailToNew('nova@example.com', 'a***@example.com', 'a@b.c'),
    ];
    const store = {
      findUserByEmail: async () => ({ id: 1, email: 'ana@example.com' }),
      replaceToken: async () => 1,
    };
    process.env.JWT_SECRET_KEY ??= 'only-for-this-test';
    await new PasswordResetService(store as any, {
      send: async (mail) => void sent.push(mail),
    }).requestReset('ana@example.com');

    expect(sent).toHaveLength(4);
    for (const { subject } of sent) expect(script).toContain(`"${subject}"`);
  });

  it('knows how the subject of a report starts, and where reports go', () => {
    const { subject } = problemReportMail('a@b.c', {
      id: 7,
      kind: 'other',
      createdAt: new Date(),
    } as any);

    expect(subject.startsWith('CodeXLogi problem report')).toBe(true);
    expect(script).toContain('"CodeXLogi problem report"');
    expect(script).toContain(
      `DEFAULT_SUPPORT_EMAIL = "${DEFAULT_SUPPORT_EMAIL}"`,
    );
  });
});
