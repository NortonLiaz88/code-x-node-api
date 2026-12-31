import {
  hashAddress,
  hashCode,
  maskEmail,
  newCode,
  sameAddress,
  sameHash,
} from './email-change.code';

describe('the code of an email change', () => {
  const secret = process.env.JWT_SECRET_KEY;
  beforeEach(() => {
    process.env.JWT_SECRET_KEY = 'a-test-secret';
  });
  afterAll(() => {
    process.env.JWT_SECRET_KEY = secret;
  });

  it('has 6 digits, zeros at the start included', () => {
    const codes = Array.from({ length: 2000 }, newCode);

    codes.forEach((code) => expect(code).toMatch(/^[0-9]{6}$/));
    expect(codes.some((code) => code.startsWith('0'))).toBe(true);
    expect(new Set(codes).size).toBeGreaterThan(1900);
  });

  it('is stored as a hash that needs the secret of the server', () => {
    const stored = hashCode('482913', 7, 'nova@example.com');
    process.env.JWT_SECRET_KEY = 'another-secret';

    expect(hashCode('482913', 7, 'nova@example.com')).not.toBe(stored);
  });

  it('can not be made with no secret at all', () => {
    delete process.env.JWT_SECRET_KEY;

    expect(() => hashCode('482913', 7, 'nova@example.com')).toThrow(
      'JWT_SECRET_KEY must be set',
    );
  });

  it('is another hash for another code, account or new email', () => {
    const stored = hashCode('482913', 7, 'nova@example.com');

    expect(sameHash(stored, hashCode('482913', 7, ' Nova@Example.com '))).toBe(
      true,
    );
    expect(sameHash(stored, hashCode('482914', 7, 'nova@example.com'))).toBe(
      false,
    );
    expect(sameHash(stored, hashCode('482913', 8, 'nova@example.com'))).toBe(
      false,
    );
    expect(sameHash(stored, hashCode('482913', 7, 'outra@example.com'))).toBe(
      false,
    );
    expect(sameHash(stored, 'short')).toBe(false);
  });

  it('is not the hash that counts a mailbox, even for the same text', () => {
    expect(hashAddress('7\nnova@example.com\n482913')).not.toBe(
      hashCode('482913', 7, 'nova@example.com'),
    );
  });

  it('counts password links apart from codes', () => {
    expect(hashAddress('ana@example.com', 'link')).not.toBe(
      hashAddress('ana@example.com', 'code'),
    );
  });

  it('counts a mailbox the same in capitals or with spaces around it', () => {
    expect(hashAddress(' Ana@Example.com ')).toBe(
      hashAddress('ana@example.com'),
    );
    expect(hashAddress('ana@example.com')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAddress('ana@example.com')).not.toContain('ana');
    expect(sameAddress(' Ana@Example.com ', 'ana@example.com')).toBe(true);
    expect(sameAddress('ana@example.com', 'ana@example.org')).toBe(false);
  });

  it.each([
    ['ana.souza@example.com', 'a***@example.com'],
    ['a@example.com', 'a***@example.com'],
    ['sem-arroba', '***'],
    ['@example.com', '***'],
  ])('masks %s as %s', (email, masked) => {
    expect(maskEmail(email)).toBe(masked);
  });
});
