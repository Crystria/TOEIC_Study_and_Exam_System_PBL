'use client';

import { studentVocabularyApi } from '../../lib/integration/repositories';
import { useResource } from './shared';
import { VocabularyFavoriteButton } from './vocabulary-favorite-button';

export function FlashcardFavorite({
  topicId,
  wordId,
  name,
}: {
  topicId: string;
  wordId: string;
  name: string;
}) {
  const word = useResource(`flashcard-favorite:${topicId}:${wordId}`, (signal) =>
    studentVocabularyApi.word(topicId, wordId, signal),
  );
  if (word.error) {
    return (
      <p className="api-actions">
        <button type="button" onClick={word.reload}>
          Tải lại trạng thái yêu thích
        </button>
      </p>
    );
  }
  if (!word.data) return null;
  return (
    <div className="api-actions">
      <VocabularyFavoriteButton
        key={wordId}
        name={name}
        favorite={word.data.favorite}
        onChange={(favorite) => studentVocabularyApi.favoriteWord(wordId, favorite)}
      />
    </div>
  );
}
