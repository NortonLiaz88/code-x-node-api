/** What a new account starts with. */
export const NEW_PROGRESS = {
  consecutiveDays: 0,
  exercises: 0,
  chat: 0,
  accumulatedDiamonds: 0,
  accumulatedExpirience: 0,
  done: 0,
  accumulatedTime: 0,
};

export interface StudyDays {
  /** Days studied in the current month, in America/Sao_Paulo. */
  studyDaysThisMonth: number;
  studyDaysTotal: number;
  /**
   * Study days in a row up to today. Only for app versions that still show
   * "dias consecutivos"; newer ones show the two numbers above.
   */
  consecutiveDays: number;
}

/** What one answer earned, and the study days after it. */
export interface NewProgress extends StudyDays {
  accumulatedDiamonds: number;
  accumulatedExpirience: number;
  /** Always null: the API can't tell how long a lesson took. */
  accumulatedTime: null;
}

/** The statistics in GET /profile/me. */
export interface ProgressSummary extends StudyDays {
  id: number;
  profileId: number;
  /** The diamond balance. */
  accumulatedDiamonds: number;
  accumulatedExpirience: number;
  /** Answers sent. A shown answer isn't one. */
  exercises: number;
  /** Right answers. */
  done: number;
  /** Conversations with the tutor that have at least one message. */
  chat: number;
  /** Always null: study time isn't measured. */
  accumulatedTime: null;
}
