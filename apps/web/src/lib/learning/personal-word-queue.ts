export type WordDraft = { word: string; phonetic: string; definition: string; example: string };
export type QueueRow = {
  key: string;
  input: WordDraft;
  status: 'waiting' | 'saved' | 'failed' | 'unknown';
  error?: string;
};

export function enqueue(input: WordDraft): QueueRow {
  return { key: crypto.randomUUID(), input, status: 'waiting' };
}
export function wordKey(word: string) {
  return word.trim().normalize('NFC').toLowerCase();
}

export function duplicateKeys(words: string[]) {
  const seen = new Set<string>(),
    duplicates = new Set<string>();
  for (const word of words) {
    const key = wordKey(word);
    if (seen.has(key)) duplicates.add(key);
    seen.add(key);
  }
  return duplicates;
}

// A retry must use the original key and body if the server may have committed the write.
export async function saveWordQueue(
  rows: QueueRow[],
  create: (input: WordDraft, key: string) => Promise<unknown>,
  failure: (error: unknown) => { unknown: boolean; message: string },
  publish: (next: QueueRow[]) => void,
  active: () => boolean = () => true,
) {
  const next = rows.slice();
  for (const [index, row] of rows.entries()) {
    if (!active()) break;
    if (row.status === 'saved') continue;
    try {
      await create(row.input, row.key);
      next[index] = { ...row, status: 'saved', error: undefined };
    } catch (error) {
      const result = failure(error);
      next[index] = {
        ...row,
        status: result.unknown ? 'unknown' : 'failed',
        error: result.message,
      };
      publish(next.slice());
      break;
    }
    publish(next.slice());
  }
  return next;
}
