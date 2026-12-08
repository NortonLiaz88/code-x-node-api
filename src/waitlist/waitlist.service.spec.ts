import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { JoinWaitlistDto } from './dto/join-waitlist.dto';
import { WAITLIST_CONSENT_VERSION } from './waitlist-consent';
import { waitlistPage } from './waitlist-page';
import { csvCell, JOINED_MESSAGE, WaitlistService } from './waitlist.service';
import { NewWaitlistEntry, WaitlistRow, WaitlistStore } from './waitlist.store';

class MemoryStore implements WaitlistStore {
  rows: WaitlistRow[] = [];

  async add(entry: NewWaitlistEntry) {
    if (this.rows.some((r) => r.email === entry.email)) return false;
    this.rows.push({
      ...entry,
      id: this.rows.length + 1,
      createdAt: entry.consentAt,
    });
    return true;
  }
  async list() {
    return [...this.rows];
  }
  async remove(id: number) {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => r.id !== id);
    return this.rows.length < before;
  }
}

const NOW = new Date('2026-12-08T12:00:00Z');
const join = (extra: Partial<JoinWaitlistDto> = {}): JoinWaitlistDto => ({
  email: 'ana@example.com',
  consentVersion: WAITLIST_CONSENT_VERSION,
  ...extra,
});

describe('WaitlistService', () => {
  let store: MemoryStore;
  let service: WaitlistService;

  beforeEach(() => {
    store = new MemoryStore();
    service = new WaitlistService(store, () => NOW);
  });

  it('saves the entry with the consent version and when it was given', async () => {
    const answer = await service.join(
      join({ name: '  Ana ', source: ' Discord ' }),
    );

    expect(answer).toEqual({ message: JOINED_MESSAGE });
    expect(store.rows).toEqual([
      {
        id: 1,
        email: 'ana@example.com',
        name: 'Ana',
        source: 'Discord',
        consentVersion: WAITLIST_CONSENT_VERSION,
        consentAt: NOW,
        createdAt: NOW,
      },
    ]);
  });

  it('keeps one entry per email, whatever the case and spaces', async () => {
    await service.join(join());
    await service.join(join({ email: '  ANA@Example.com ' }));
    expect(store.rows).toHaveLength(1);
  });

  it('answers the same for an email already on the list', async () => {
    await service.join(join());
    expect(await service.join(join())).toEqual({ message: JOINED_MESSAGE });
  });

  it('saves empty optional fields as nothing', async () => {
    await service.join(join({ name: '   ', source: '' }));
    expect(store.rows[0]).toMatchObject({ name: null, source: null });
  });

  it('answers a bot that fills the hidden field but saves nothing', async () => {
    const answer = await service.join(join({ website: 'http://spam' }));
    expect(answer).toEqual({ message: JOINED_MESSAGE });
    expect(store.rows).toHaveLength(0);
  });

  it('exports a CSV with a header and one line per person', async () => {
    await service.join(join({ name: 'Ana "A"' }));
    const csv = await service.exportCsv();

    expect(csv.split('\r\n')).toEqual([
      'id,email,name,source,consentVersion,consentAt,createdAt',
      `"1","ana@example.com","Ana ""A""",,"${WAITLIST_CONSENT_VERSION}","${NOW.toISOString()}","${NOW.toISOString()}"`,
      '',
    ]);
  });

  it('removes someone on request, and says when there is no such entry', async () => {
    await service.join(join());
    await service.remove(1);
    expect(store.rows).toHaveLength(0);
    await expect(service.remove(1)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('csvCell', () => {
  it.each(['=HYPERLINK("x")', '+1', '-1', '@SUM(A1)'])(
    'stops a spreadsheet from running %s',
    (value) => {
      expect(csvCell(value).startsWith(`"'`)).toBe(true);
    },
  );

  it('leaves plain text alone', () => {
    expect(csvCell('Ana')).toBe('"Ana"');
    expect(csvCell(null)).toBe('');
  });
});

describe('JoinWaitlistDto', () => {
  const errorsFor = async (body: object) => {
    const errors = await validate(plainToInstance(JoinWaitlistDto, body));
    return errors.map((e) => e.property);
  };

  it('accepts an email with the current consent', async () => {
    expect(await errorsFor(join({ email: ' ana@example.com ' }))).toEqual([]);
  });

  it('needs a valid email', async () => {
    expect(await errorsFor(join({ email: 'ana' }))).toEqual(['email']);
  });

  it('needs the current consent version', async () => {
    expect(await errorsFor(join({ consentVersion: '2020-01-01' }))).toEqual([
      'consentVersion',
    ]);
    expect(await errorsFor({ email: 'ana@example.com' })).toEqual([
      'consentVersion',
    ]);
  });

  it('limits the optional fields', async () => {
    expect(await errorsFor(join({ name: 'a'.repeat(81) }))).toEqual(['name']);
    expect(await errorsFor(join({ source: 'a'.repeat(201) }))).toEqual([
      'source',
    ]);
  });
});

describe('waitlist page', () => {
  it('shows the consent text and sends the current version', () => {
    const html = waitlistPage();
    expect(html).toContain('<html lang="pt-BR">');
    expect(html).toContain('só para me convidar para o teste beta');
    expect(html).toContain(`consentVersion: "${WAITLIST_CONSENT_VERSION}"`);
  });
});
