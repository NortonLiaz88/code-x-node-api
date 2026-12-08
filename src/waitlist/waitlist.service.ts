import { NotFoundException } from '@nestjs/common';
import { JoinWaitlistDto } from './dto/join-waitlist.dto';
import { WaitlistRow, WaitlistStore } from './waitlist.store';

// The same answer for a new email, one already on the list and a bot, so
// the form never tells anyone who has signed up.
export const JOINED_MESSAGE =
  'Pronto! Você está na lista. Vamos escrever para o seu email quando houver uma vaga no teste.';

const CSV_COLUMNS: (keyof WaitlistRow)[] = [
  'id',
  'email',
  'name',
  'source',
  'consentVersion',
  'consentAt',
  'createdAt',
];

/**
 * One CSV cell. Quotes it, and stops a spreadsheet from running a value
 * that starts like a formula (=, +, -, @, tab, return).
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

const optional = (text?: string) => text?.trim() || null;

export class WaitlistService {
  constructor(
    private readonly store: WaitlistStore,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async join(data: JoinWaitlistDto): Promise<{ message: string }> {
    if (!data.website) {
      await this.store.add({
        email: data.email.trim().toLowerCase(),
        name: optional(data.name),
        source: optional(data.source),
        consentVersion: data.consentVersion,
        consentAt: this.now(),
      });
    }
    return { message: JOINED_MESSAGE };
  }

  list() {
    return this.store.list();
  }

  async exportCsv(): Promise<string> {
    const rows = await this.store.list();
    const lines = [
      CSV_COLUMNS.join(','),
      ...rows.map((row) => CSV_COLUMNS.map((c) => csvCell(row[c])).join(',')),
    ];
    return lines.join('\r\n') + '\r\n';
  }

  async remove(id: number): Promise<void> {
    if (!(await this.store.remove(id))) {
      throw new NotFoundException();
    }
  }
}
