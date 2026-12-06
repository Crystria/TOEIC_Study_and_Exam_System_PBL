export function VocabularyTopicProgress({
  progress,
  compact = false,
}: {
  progress: { total: number; learned: number; due: number; mastered: number };
  compact?: boolean;
}) {
  const metrics = [
    { label: 'Tổng số từ', value: progress.total },
    { label: 'Học', value: `${progress.learned}/${progress.total}` },
    { label: 'Cần ôn', value: progress.due },
    { label: 'Đã thuộc', value: progress.mastered },
  ];

  return (
    <dl className={`vocabulary-progress${compact ? ' vocabulary-progress-compact' : ''}`}>
      {metrics.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
