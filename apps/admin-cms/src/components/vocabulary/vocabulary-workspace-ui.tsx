import Link from 'next/link';
import type { ReactNode, SVGProps } from 'react';
import { Icon, type IconName } from '../../../../web/src/components/ui/icon';

const existingIcons = {
  book: 'book',
  topics: 'grid',
  'arrow-right': 'arrow',
  'chevron-right': 'chevron',
  search: 'search',
  layers: 'layers',
  edit: 'pencil',
  close: 'close',
} satisfies Record<string, IconName>;

export function VocabularyWorkspaceIcon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: keyof typeof existingIcons | 'plus' | 'folder' }) {
  if (name !== 'plus' && name !== 'folder') return <Icon name={existingIcons[name]} {...props} />;
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d={name === 'plus' ? 'M12 5v14M5 12h14' : 'M3 19V5h7l2 3h9v11H3Z'} />
    </svg>
  );
}

export function VocabularyWorkspaceHeader({
  kind,
  title,
  description,
  actions,
  back,
}: {
  kind: 'topics' | 'vocabulary';
  title: string;
  description?: string;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <header className={`vw-header vw-header--${kind}`}>
      {back && (
        <Link className="vw-back" href={back.href}>
          <VocabularyWorkspaceIcon name="arrow-right" />
          {back.label}
        </Link>
      )}
      <div className="vw-header-main">
        <div className="vw-header-icon">
          <VocabularyWorkspaceIcon name={kind === 'topics' ? 'layers' : 'book'} />
        </div>
        <div className="vw-header-copy">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="vw-header-actions">{actions}</div>}
      </div>
    </header>
  );
}

export function VocabularyDetailsToggle({
  expanded,
  controls,
  label,
  onToggle,
}: {
  expanded: boolean;
  controls: string;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="cms-vocabulary-icon-action"
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={controls}
      title={expanded ? 'Thu gọn chi tiết' : label}
      onClick={onToggle}
    >
      <Icon name="eye" />
    </button>
  );
}

export function VocabularyTopicLinks({
  topics,
}: {
  topics: readonly { topicId: string; topicName?: string }[];
}) {
  if (!topics.length) return <span className="vw-api-word-topic">Chưa có chủ đề</span>;
  return (
    <ul className="vw-word-topic-links" aria-label="Chủ đề của từ vựng" role="list">
      {topics.map(({ topicId, topicName }) => (
        <li key={topicId}>
          <Link className="vw-api-word-topic" href={`/topics/${encodeURIComponent(topicId)}`}>
            {topicName ?? 'Xem chủ đề'}
          </Link>
        </li>
      ))}
    </ul>
  );
}
