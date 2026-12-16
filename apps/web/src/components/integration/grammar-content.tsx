import { useState } from 'react';

import { parseLessonMarkdown } from '../../lib/learning/markdown';
import { LessonMarkdown } from '../learning/lesson-markdown';

export function GrammarContent({ content }: { content: string }) {
  const headings = parseLessonMarkdown(content).filter((block) => block.kind === 'heading');
  const [selected, setSelected] = useState(headings[0]?.id);
  const article = <LessonMarkdown content={content} />;
  if (!headings.length) return article;

  const links = (
    <nav aria-label="Mục lục bài ngữ pháp">
      {headings.map(({ id, level, text }) => (
        <a
          key={id}
          href={`#${id}`}
          aria-current={selected === id ? 'location' : undefined}
          style={{ paddingInlineStart: level > 2 ? '1.5rem' : '0.75rem' }}
          onClick={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            const heading = document.getElementById(id);
            if (!heading) return;
            event.preventDefault();
            setSelected(id);
            const disclosure = event.currentTarget.closest('details');
            if (disclosure) disclosure.open = false;
            heading.focus({ preventScroll: true });
            heading.scrollIntoView({ block: 'start' });
          }}
        >
          {text}
        </a>
      ))}
    </nav>
  );

  return (
    <div className="grammar-content">
      <aside className="grammar-outline">
        <strong>Mục lục</strong>
        {links}
      </aside>
      <details className="grammar-outline">
        <summary>Mục lục</summary>
        {links}
      </details>
      {article}
    </div>
  );
}
