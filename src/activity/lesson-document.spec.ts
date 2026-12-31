import {
  isPublished,
  positionOf,
  questionOf,
  statusOf,
  topicOf,
} from './lesson-document';

describe('positionOf', () => {
  it('reads a whole number, and nothing else, as a position', () => {
    const positions = [1, 0, 2.5, '3', null, undefined].map((position) =>
      positionOf({ _id: 'a', position }),
    );

    expect(positions).toEqual([1, 0, null, null, null, null]);
  });
});

describe('questionOf', () => {
  it('needs a text that is not blank', () => {
    const questions = ['2 * 3?', '  ', 7, undefined].map((question) =>
      questionOf({ _id: 'a', question }),
    );

    expect(questions).toEqual(['2 * 3?', null, null, null]);
  });
});

describe('topicOf', () => {
  it('reads a text, without the spaces around it, or nothing', () => {
    const topics = [' Recursion ', '', 7, null, undefined].map((topic) =>
      topicOf({ _id: 'a', topic }),
    );

    expect(topics).toEqual(['Recursion', null, null, null, null]);
  });
});

describe('isPublished', () => {
  it('takes a lesson out of the path only when its document says so', () => {
    const published = [false, true, undefined, null, 'false', 0].map((mark) =>
      isPublished({ _id: 'a', published: mark }),
    );
    expect(published).toEqual([false, true, true, true, true, true]);
  });
});

describe('statusOf', () => {
  it('is a draft unless the document says official', () => {
    const statuses = ['official', 'draft', 'reviewed', undefined, true].map(
      (status) => statusOf({ _id: 'a', status }),
    );
    expect(statuses).toEqual(['official', 'draft', 'draft', 'draft', 'draft']);
  });
});
