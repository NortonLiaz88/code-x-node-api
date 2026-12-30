import { Language, Interest, Destination, Knowledge } from '@prisma/client';
import { ProgressSummary } from 'src/progress/dto/progress.dto';

// DTO para Profile
export interface ProfileDTO {
  id: number;
  userId: number;
  profileImage: string | null;
  programmingLanguages: Language[];
  activeProgrammingLanguage: Language;
  knowledgeLevel: Knowledge | null;
  interests: Interest[];
  motivation: string | null;
  destination: Destination | null;
  anotherInterest: string | null;
  anotherDestination: string | null;
  createdAt: string;
  updatedAt: string;
}

// DTO para User
export interface ProfileResponseDTO {
  id: number;
  email: string;
  username: string;
  name: string;
  lastName: string;
  phoneNumber: string;
  createdAt: string;
  updatedAt: string;
  /** The diamond balance, the same number as progress.accumulatedDiamonds. */
  diamonds: number;
  experience: number;
  profile: ProfileDTO;
  progress: ProgressSummary | null;
}
