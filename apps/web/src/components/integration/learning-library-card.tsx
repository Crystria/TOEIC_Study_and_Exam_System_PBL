import Link from 'next/link';
import type { ReactNode } from 'react';

type LearningLibraryCardProps = {
  title: string;
  openLabel: string;
  children: ReactNode;
  eyebrow?: ReactNode;
  actions?: ReactNode;
} & ({ href: string; onOpen?: never } | { href?: never; onOpen: () => void });

export function GrammarCategory({ level }: { level: string }) {
  return (
    <div className="grammar-cover">
      <div>
        <span>Danh mục</span>
        <strong>{level}</strong>
      </div>
      <svg aria-hidden="true" viewBox="0 0 108 76" width="108" height="76">
        <ellipse cx="54" cy="67" rx="43" ry="5" fill="currentColor" opacity=".13" />
        <path d="M7 18Q31 14 54 26Q77 14 101 18V62Q77 58 54 68Q31 58 7 62Z" fill="currentColor" />
        <path d="M13 11Q36 10 54 21Q72 10 95 11V55Q73 55 54 63Q35 55 13 55Z" fill="white" />
        <path d="M54 21Q72 10 95 11V55Q73 55 54 63Z" fill="currentColor" opacity=".15" />
        <path
          d="M22 24l21 5m-21 5 21 5m-21 5 13 3m30-12 20-5m-20 15 15-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          opacity=".55"
        />
        <path d="M75 13l11-2v17l-6-3-5 5Z" fill="#ffb532" />
      </svg>
    </div>
  );
}

export function LearningLibraryCard(props: LearningLibraryCardProps) {
  return (
    <article className="api-card personal-learning-card learning-library-card">
      {props.eyebrow}
      <h2>
        {props.href !== undefined ? (
          <Link href={props.href} className="learning-card-open" aria-label={props.openLabel}>
            {props.title}
          </Link>
        ) : (
          <button
            type="button"
            className="learning-card-open"
            aria-label={props.openLabel}
            aria-haspopup="dialog"
            onClick={props.onOpen}
          >
            {props.title}
          </button>
        )}
      </h2>
      {props.children}
      {props.actions && (
        <div className="personal-learning-card-actions learning-card-actions">{props.actions}</div>
      )}
    </article>
  );
}
