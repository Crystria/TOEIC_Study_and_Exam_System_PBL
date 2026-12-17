'use client';
/* eslint-disable @next/next/no-img-element -- The repository validates server media URLs. */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { PersonalWord } from '../../lib/integration/personal-learning';
import { VocabularyEnglishDefinition } from '../learning/vocabulary-english-definition';
import { Icon } from '../ui/icon';
import { AudioPlayer } from '../ui/audio-player';

export function WordList({
  children,
  personal = false,
}: {
  children: ReactNode;
  personal?: boolean;
}) {
  return (
    <div className="word-list" data-personal={personal || undefined}>
      <table aria-label="Danh sách từ vựng">
        <thead>
          <tr>
            <th scope="col">Từ vựng</th>
            <th scope="col">Nghĩa</th>
            {!personal && <th scope="col">Trạng thái học</th>}
            <th scope="col">Thao tác</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function WordListRow({
  word,
  expanded,
  onToggle,
  status,
  actions,
  notice,
}: {
  word: PersonalWord;
  expanded: boolean;
  onToggle: () => void;
  status?: ReactNode;
  actions: ReactNode;
  notice?: ReactNode;
}) {
  const panelId = useId();
  const row = useRef<HTMLTableRowElement>(null);
  useEffect(() => {
    if (!expanded || !row.current) return;
    const bounds = row.current.getBoundingClientRect();
    if (bounds.top < 96 || bounds.bottom > window.innerHeight - 120)
      row.current.scrollIntoView({ block: 'start' });
  }, [expanded]);
  return (
    <>
      <tr ref={row} className="word-summary" data-open={expanded}>
        <th scope="row">
          <button
            type="button"
            className="word-term"
            lang="en"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={onToggle}
          >
            {word.word}
          </button>
        </th>
        <td>
          <span className="word-meaning">{word.meaning}</span>
        </td>
        {status && <td>{status}</td>}
        <td>
          <div className="word-actions">
            {actions}
            <button
              type="button"
              className="word-toggle"
              aria-expanded={expanded}
              aria-controls={panelId}
              aria-label={`${expanded ? 'Thu gọn' : 'Xem chi tiết'} ${word.word}`}
              title={expanded ? 'Thu gọn' : 'Xem chi tiết'}
              onClick={onToggle}
            >
              <Icon name="down" />
            </button>
          </div>
        </td>
      </tr>
      <tr className="word-panel" id={panelId} hidden={!expanded}>
        <td colSpan={status ? 4 : 3}>
          {expanded && (
            <>
              {notice}
              <article className="vocabulary-entry-card shared-vocabulary-detail">
                <div className="vocabulary-entry-term">
                  {(word.pronunciation || word.partOfSpeech) && (
                    <dl>
                      {word.pronunciation && (
                        <div>
                          <dt>Phiên âm</dt>
                          <dd>{word.pronunciation}</dd>
                        </div>
                      )}
                      {word.partOfSpeech && (
                        <div>
                          <dt>Từ loại</dt>
                          <dd>{word.partOfSpeech}</dd>
                        </div>
                      )}
                    </dl>
                  )}

                  {word.imageUrl && (
                    <div className="vocabulary-entry-image">
                      <ServerImage source={word.imageUrl} label={word.word} />
                    </div>
                  )}
                </div>
                <dl className="vocabulary-entry-details">
                  <div>
                    <dt>Dịch nghĩa</dt>
                    <dd>
                      {word.meaning}
                      <VocabularyEnglishDefinition definition={word.englishDefinition} />
                    </dd>
                  </div>
                  {word.example && (
                    <div>
                      <dt>Ví dụ</dt>
                      <dd lang="en">{word.example}</dd>
                    </div>
                  )}
                </dl>
              </article>
              {word.audioUrl && (
                <AudioPlayer
                  mode="server"
                  source={word.audioUrl}
                  label={`Nghe phát âm ${word.word}`}
                  stopKey={word.id}
                  missingMessage="Bạn vẫn có thể học qua văn bản."
                />
              )}
            </>
          )}
        </td>
      </tr>
    </>
  );
}

function ServerImage({ source, label }: { source: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <div role="status">
      <p>Chưa tải được hình ảnh.</p>
      <button type="button" onClick={() => setFailed(false)}>
        Tải lại hình ảnh
      </button>
    </div>
  ) : (
    <img src={source} alt={label} loading="lazy" onError={() => setFailed(true)} />
  );
}
