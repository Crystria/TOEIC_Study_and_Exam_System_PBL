/** Content management is available independently of experimental account writes. */
export function cmsContentWritesEnabled(environment?: string, setting?: string) {
  return ['local', 'test'].includes(environment ?? '') && setting !== 'disabled';
}

export const vocabularyWorkbookImportPath = 'learning/admin/vocabularies/import';
export const vocabularyDuplicateCheckPath = 'learning/admin/vocabularies/duplicates';
export const MAX_VOCABULARY_IMPORT_BYTES = 4 * 1024 * 1024;

export function isTopicVocabularyMutation(path: string, method: string) {
  return (
    (method === 'POST' && /^learning\/admin\/vocabulary-topics\/[^/]+\/vocabularies$/.test(path)) ||
    (method === 'DELETE' &&
      /^learning\/admin\/vocabulary-topics\/[^/]+\/vocabularies(?:\/[^/]+)?$/.test(path))
  );
}

export function isCmsContentMutation(path: string, method: string) {
  const collection =
    '(questions|question-groups|tests|learning/admin/(lessons|vocabularies|vocabulary-topics))';
  return (
    (method === 'POST' && new RegExp(`^${collection}$`).test(path)) ||
    (method === 'POST' &&
      (path === 'learning/admin/vocabularies/bulk' || path === vocabularyWorkbookImportPath)) ||
    isTopicVocabularyMutation(path, method) ||
    (['PATCH', 'DELETE'].includes(method) && new RegExp(`^${collection}/[^/]+$`).test(path)) ||
    (method === 'POST' &&
      (path === 'tests/media/presign' ||
        /^(questions|question-groups)\/[^/]+\/media\/presign$/.test(path) ||
        /^learning\/vocabularies\/[^/]+\/media\/(presign|confirm)$/.test(path)))
  );
}
