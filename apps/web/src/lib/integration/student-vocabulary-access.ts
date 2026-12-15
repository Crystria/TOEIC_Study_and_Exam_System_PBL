const base = 'learning/student-vocabulary/';

export function isStudentVocabularyRoute(path: string, method: string): boolean {
  if (!path.startsWith(base)) return false;
  const suffix = path.slice(base.length);
  const favorite = /^favorites\/(topics|words)\/[^/]+$/.test(suffix);
  switch (method) {
    case 'GET':
      return /^(topics(?:\/[^/]+(?:\/words(?:\/[^/]+)?)?)?|favorites\/(topics|words)|recent)$/.test(
        suffix,
      );
    case 'PUT':
      return (
        favorite ||
        /^(topics\/[^/]+\/(visit|words\/[^/]+\/view)|words\/[^/]+\/learned)$/.test(suffix)
      );
    case 'DELETE':
      return favorite || /^recent\/[^/]+$/.test(suffix);
    default:
      return false;
  }
}
