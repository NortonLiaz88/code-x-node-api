import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ReportAnswerDto } from './dto/report-answer.dto';
import { TutorReportsService } from './tutor-reports.service';
import {
  NewTutorReport,
  TutorReportRow,
  TutorReportStore,
} from './tutor-reports.store';

// Profile 7 owns conversation "abc" (chat 3).
class MemoryStore implements TutorReportStore {
  added: NewTutorReport[] = [];
  rows: TutorReportRow[] = [];

  async chatOf(profileId: number, referenceId: string) {
    return profileId === 7 && referenceId === 'abc' ? 3 : null;
  }
  async add(report: NewTutorReport) {
    this.added.push(report);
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

const errorsOf = async (body: object) =>
  (await validate(plainToInstance(ReportAnswerDto, body))).map(
    (e) => e.property,
  );

describe('TutorReportsService', () => {
  let store: MemoryStore;
  let service: TutorReportsService;

  beforeEach(() => {
    store = new MemoryStore();
    service = new TutorReportsService(store);
  });

  it("saves the report against the student's conversation", async () => {
    await service.report(7, 'abc', {
      reason: 'offensive',
      answer: 'A resposta',
      question: '  O que é uma pilha? ',
    });

    expect(store.added).toEqual([
      {
        chatId: 3,
        reason: 'offensive',
        answer: 'A resposta',
        question: 'O que é uma pilha?',
      },
    ]);
  });

  it('saves no question when there was none', async () => {
    await service.report(7, 'abc', { reason: 'wrong', answer: 'A resposta' });

    expect(store.added[0].question).toBeNull();
  });

  it("refuses a conversation that is not the student's", async () => {
    await expect(
      service.report(8, 'abc', { reason: 'other', answer: 'A resposta' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(store.added).toEqual([]);
  });

  it('removes a reviewed report, and 404s on an unknown one', async () => {
    store.rows = [
      {
        id: 1,
        reason: 'other',
        answer: 'x',
        question: null,
        createdAt: new Date(),
        referenceId: 'abc',
      },
    ];

    await service.remove(1);
    expect(store.rows).toEqual([]);
    await expect(service.remove(1)).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('ReportAnswerDto', () => {
    it('accepts the three reasons', async () => {
      for (const reason of ['offensive', 'wrong', 'other']) {
        expect(await errorsOf({ reason, answer: 'x' })).toEqual([]);
      }
    });

    it('refuses an unknown reason, an empty answer and a huge question', async () => {
      expect(
        await errorsOf({
          reason: 'spam',
          answer: '',
          question: 'x'.repeat(4001),
        }),
      ).toEqual(['reason', 'answer', 'question']);
    });
  });
});
