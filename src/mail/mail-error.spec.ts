import { mailErrorCode } from './mail-error';

describe('mailErrorCode', () => {
  it('says the code of a refusal and never the address in its message', () => {
    const refusal = Object.assign(
      new Error('550 <ana.silva@example.com>: mailbox unavailable'),
      { code: 'EENVELOPE', responseCode: 550 },
    );

    expect(mailErrorCode(refusal)).toBe('EENVELOPE 550');
  });

  it('says there is no code when there is none it can trust', () => {
    for (const err of [
      new Error('ana@example.com'),
      { code: 'ana@example.com' },
      null,
      undefined,
      'ana@example.com',
    ]) {
      expect(mailErrorCode(err)).toBe('no code');
    }
  });
});
