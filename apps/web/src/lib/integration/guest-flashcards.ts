import { gateway, GatewayError } from './client';
import { ContractError } from './contracts';
import {
  parseGuestCards,
  parseGuestQuiz,
  parseGuestQuizResult,
  parseGuestTopics,
} from './guest-contracts';

export type GuestTopic = ReturnType<typeof parseGuestTopics>['items'][number];
export type GuestDeck = ReturnType<typeof parseGuestCards> & { topic: GuestTopic };
export type GuestCard = GuestDeck['vocabularies'][number];
export type GuestQuiz = ReturnType<typeof parseGuestQuiz>['quiz'];

export type StudyProgress = {
  position: number;
  flipped: boolean;
  completed: ReadonlySet<string>;
  finished: boolean;
};

export function beginStudy(): StudyProgress {
  return { position: 0, flipped: false, completed: new Set(), finished: false };
}

export function stepStudy(
  cards: readonly GuestCard[],
  progress: StudyProgress,
  action: 'flip' | 'previous' | 'next' | 'review',
): StudyProgress {
  const { position, flipped, completed, finished } = progress;
  const id = cards[position].vocabularyId;
  if (finished) return action === 'review' ? { ...progress, finished: false } : progress;
  if (action === 'flip') return { ...progress, flipped: !flipped };
  if (action === 'previous' && position > 0)
    return { ...progress, position: position - 1, flipped: false };
  if (action !== 'next') return progress;

  const learned = new Set(completed).add(id);
  const last = position === cards.length - 1;
  return {
    position: last ? position : position + 1,
    flipped: last && flipped,
    completed: learned,
    finished: last && learned.size === cards.length,
  };
}

export function guestSessionEnded(cause: unknown) {
  return cause instanceof GatewayError && [401, 404, 410].includes(cause.status);
}

export const guestFlashcards = {
  async topics(page: number, signal: AbortSignal) {
    const path = 'guest/learning/topics?page=' + page + '&size=6';
    return parseGuestTopics(await gateway(path, { signal }));
  },
  async start(topic: GuestTopic): Promise<GuestDeck> {
    const data = await gateway('guest/learning/start', {
      method: 'POST',
      body: { topicId: topic.topicId },
    });
    return { ...parseGuestCards(data), topic };
  },
  async quiz(deck: GuestDeck, progress: StudyProgress): Promise<GuestQuiz> {
    const vocabularyIds = Array.from(progress.completed);
    if (
      !progress.finished ||
      vocabularyIds.length !== deck.vocabularies.length ||
      !deck.vocabularies.every((card) => progress.completed.has(card.vocabularyId))
    )
      throw new ContractError('guest.incompleteDeck');
    const response = await gateway('guest/learning/quiz', {
      method: 'POST',
      body: { sessionId: deck.sessionId, vocabularyIds },
    });
    return parseGuestQuiz(response, vocabularyIds).quiz;
  },
  async submit(sessionId: string, quiz: GuestQuiz, choices: ReadonlyMap<string, string>) {
    const answers = quiz.map(({ questionId, options }) => {
      const selectedOption = choices.get(questionId);
      if (!options.some((option) => option.code === selectedOption))
        throw new ContractError('guest.incompleteQuiz');
      return { questionId, selectedOption };
    });
    const response = await gateway('guest/learning/submit', {
      method: 'POST',
      body: { sessionId, answers },
    });
    return parseGuestQuizResult(response).correctCount;
  },
};
