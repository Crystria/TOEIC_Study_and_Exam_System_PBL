export type VocabularySaveReceipt = {
  topicId?: string;
  items: Array<{ id?: string; word: string; listName?: string }>;
  savedCount?: number;
  warning?: string;
};

const storageKey = 'cms.vocabulary-save-result';
const maxSavedItems = 5_000;
type StoredReceipt = { token: string; receipt: VocabularySaveReceipt };
let current: StoredReceipt | undefined;

export function vocabularyWarehouseHref(topicId?: string, token?: string) {
  const params = new URLSearchParams();
  if (topicId) params.set('topicId', topicId);
  if (token) params.set('saved', token);
  const query = params.toString();
  return query ? `/vocabulary?${query}` : '/vocabulary';
}

export function rememberVocabularySaveReceipt(receipt: VocabularySaveReceipt) {
  const token = crypto.randomUUID();
  current = { token, receipt };
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(current));
  } catch {
    // The current tab can still open the result without session storage.
  }
  return token;
}

export function getVocabularySaveReceipt(token: string) {
  if (current?.token === token) return current.receipt;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as StoredReceipt | null;
    const receipt = saved?.receipt;
    if (
      saved?.token === token &&
      receipt &&
      (receipt.topicId === undefined || typeof receipt.topicId === 'string') &&
      (receipt.warning === undefined || typeof receipt.warning === 'string') &&
      Array.isArray(receipt.items) &&
      receipt.items.length <= maxSavedItems &&
      (receipt.savedCount === undefined ||
        (Number.isSafeInteger(receipt.savedCount) &&
          receipt.savedCount >= receipt.items.length &&
          receipt.savedCount <= maxSavedItems)) &&
      receipt.items.every(
        (item) =>
          item &&
          typeof item.word === 'string' &&
          (item.id === undefined || typeof item.id === 'string') &&
          (item.listName === undefined || typeof item.listName === 'string'),
      )
    ) {
      return receipt;
    }
  } catch {
    // A missing or unavailable receipt can still open the topic's full list.
  }
}
