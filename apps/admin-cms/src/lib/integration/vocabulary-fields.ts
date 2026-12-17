import type { VocabularyInput } from './content-api';

export const vocabularyFields = [
  ['word', 'Từ vựng', 255],
  ['partOfSpeech', 'Từ loại', 255],
  ['phonetic', 'Phiên âm', 255],
  ['definition', 'Nghĩa tiếng Việt', 10000],
  ['example', 'Ví dụ', 10000],
  ['englishDefinition', 'English definition', 10000],
] as const satisfies ReadonlyArray<readonly [keyof VocabularyInput, string, number]>;
