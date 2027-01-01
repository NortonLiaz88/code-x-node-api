import {
  DayOfWeek,
  Destination,
  Interest,
  Knowledge,
  Language,
  SocialProvider,
  TimeSlot,
} from '@prisma/client';
import { GetUserModel } from 'src/domain/models/user';

export interface UserCreationProfile {
  knowledge: Knowledge;
  programmingLanguage: Language;
  interests: Interest[];
  motivation?: string;
  destination?: Destination;
  anotherInterest?: string;
  anotherDestination?: string;
}

export interface UserCreationSchedule {
  name: string;
  icon: string;
  color: string;
  goalCount: number;
  goalFrequency: number;
  days: DayOfWeek[];
  timeSlot: TimeSlot;
  remind: boolean;
}

export interface AddUserModel {
  // name: string;
  // lastName: string;
  password: string;
  username: string;
  phoneNumber?: string;
  email: string;
  profile: UserCreationProfile;
  schedule?: UserCreationSchedule;
  // The privacy policy version the student accepted.
  privacyPolicyVersion: string;
  // Signing up with Google, GitHub or Facebook: saved with the account.
  socialLogin?: { provider: SocialProvider; providerUserId: string };
}

export interface AddUser {
  add: (user: AddUserModel) => Promise<GetUserModel>;
}
