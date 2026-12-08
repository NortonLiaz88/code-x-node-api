import { Injectable } from '@nestjs/common';
import { PrismaClientService } from 'src/infra/orm/prisma/prisma-client.service';

export type WaitlistRow = {
  id: number;
  email: string;
  name: string | null;
  source: string | null;
  consentVersion: string;
  consentAt: Date;
  createdAt: Date;
};

export type NewWaitlistEntry = Omit<WaitlistRow, 'id' | 'createdAt'>;

export interface WaitlistStore {
  // Adds the entry; false when the email is already on the list.
  add(entry: NewWaitlistEntry): Promise<boolean>;
  // Oldest first, the order people joined.
  list(): Promise<WaitlistRow[]>;
  // False when there was no such entry.
  remove(id: number): Promise<boolean>;
}

export const WAITLIST_STORE = Symbol('WAITLIST_STORE');

@Injectable()
export class PrismaWaitlistStore implements WaitlistStore {
  constructor(private readonly prisma: PrismaClientService) {}

  async add(entry: NewWaitlistEntry) {
    const result = await this.prisma.waitlistEntry.createMany({
      data: [entry],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  list() {
    return this.prisma.waitlistEntry.findMany({ orderBy: { id: 'asc' } });
  }

  async remove(id: number) {
    const result = await this.prisma.waitlistEntry.deleteMany({
      where: { id },
    });
    return result.count === 1;
  }
}
