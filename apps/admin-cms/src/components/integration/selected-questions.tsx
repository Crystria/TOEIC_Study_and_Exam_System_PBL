'use client';
import { useState, type ReactNode } from 'react';
import { Icon } from '../../../../web/src/components/ui/icon';
import { useResource } from '../../../../web/src/components/integration/shared';
import { bankApi } from '../../lib/integration/content-api';
import { readTestContent, type TestQuestionReference as Ref } from '../../lib/tests/content-reader';
import { GroupContent } from './question-content';
import styles from './test-editor.module.css';

export function SelectedQuestions({
  revision = 0,
  refs,
  active,
  onEdit,
  replace,
}: {
  revision?: number;
  refs: Ref[];
  active: number;
  onEdit: (id: string, number: number) => void;
  replace: (refs: Ref[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const rows = refs.map((ref, index) => ({ ref, index })).filter(({ ref }) => ref.part === active);
  function move(index: number, offset: number) {
    const copy = [...refs];
    [copy[index], copy[index + offset]] = [copy[index + offset], copy[index]];
    replace(copy);
  }
  return (
    <details className={styles.selection} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Câu đã chọn ({rows.length})</summary>
      {open &&
        (rows.length === 0 ? (
          <p>Chưa chọn câu nào cho Part {active}.</p>
        ) : (
          <QuestionRows
            revision={revision}
            rows={rows.map(({ ref, index }) => {
              const number = index + 1;
              return {
                ref,
                number,
                actions: (
                  <div className={styles.bankActions}>
                    <button
                      type="button"
                      className={styles.editQuestion}
                      title="Chỉnh sửa câu hỏi"
                      aria-label={'Chỉnh sửa câu đã chọn ' + number}
                      onClick={() => onEdit(ref.questionId, number)}
                    >
                      <Icon name="pencil" />
                    </button>
                    <button
                      type="button"
                      className={styles.moveQuestion}
                      aria-label={'Đưa câu ' + number + ' lên'}
                      title="Đưa lên"
                      disabled={refs[index - 1]?.part !== active}
                      onClick={() => move(index, -1)}
                    >
                      <Icon name="up" />
                    </button>
                    <button
                      type="button"
                      className={styles.moveQuestion}
                      aria-label={'Đưa câu ' + number + ' xuống'}
                      title="Đưa xuống"
                      disabled={refs[index + 1]?.part !== active}
                      onClick={() => move(index, 1)}
                    >
                      <Icon name="down" />
                    </button>
                    <button
                      type="button"
                      className={styles.removeQuestion}
                      title="Bỏ khỏi đề"
                      aria-label={'Bỏ câu ' + number + ' khỏi đề'}
                      onClick={() => replace(refs.filter((r) => r.questionId !== ref.questionId))}
                    >
                      <Icon name="minus" />
                    </button>
                  </div>
                ),
              };
            })}
          />
        ))}
    </details>
  );
}

export function QuestionRows({
  revision = 0,
  rows,
}: {
  revision?: number;
  rows: Array<{
    ref: Ref;
    number: number;
    actions: ReactNode;
    groupId?: string | null;
    fallback?: string;
    warning?: string;
  }>;
}) {
  const ids = rows.map(({ ref }) => ref.questionId).sort();
  const content = useResource(
    JSON.stringify(ids),
    (signal) =>
      readTestContent(
        rows.map(({ ref }) => ref),
        bankApi,
        signal,
      ),
    revision,
  );
  const results = new Map(
    content.data?.questions.map(({ reference, result }) => [reference.questionId, result]),
  );

  const sections = new Map<string, typeof rows>();
  for (const row of rows) {
    const key = row.groupId || '';
    const items = sections.get(key) ?? [];
    items.push(row);
    sections.set(key, items);
  }
  function renderRow({ ref, number, actions, fallback, warning }: (typeof rows)[number]) {
    const result = results.get(ref.questionId);
    const question = result?.status === 'fulfilled' ? result.value : undefined;
    const q = question?.input;
    const shared = q?.groupId ? content.data?.groups.get(q.groupId) : undefined;
    const group = shared?.status === 'fulfilled' ? shared.value : undefined;
    const image = question?.imageUrl;
    const audio = question?.audioUrl || group?.audioUrl;
    const text =
      q?.questionText.trim() ||
      q?.transcript?.trim() ||
      group?.transcript ||
      group?.passageText ||
      q?.options.map((o) => o.optionText).join(' · ');

    return (
      <li key={ref.questionId}>
        <div className={styles.identity}>
          {image && (
            <a href={image} target="_blank" rel="noreferrer" title="Mở ảnh gốc">
              {/* eslint-disable-next-line @next/next/no-img-element -- API media preview */}
              <img src={image} loading="lazy" alt={'Ảnh câu ' + number} />
            </a>
          )}
          <div>
            <strong>Câu {number}</strong>
            {q?.correctOption && <small>Đáp án {q.correctOption}</small>}
            {warning && <div className={styles.warning}>{warning}</div>}
            {!q && fallback && <p>{fallback}</p>}
            {content.loading ? (
              <p>Đang tải câu hỏi…</p>
            ) : !q ? (
              <button type="button" onClick={content.reload}>
                Tải lại câu hỏi
              </button>
            ) : (
              <>
                <p title={text}>{text}</p>
                <details
                  onToggle={(e) => {
                    if (!e.currentTarget.open) e.currentTarget.querySelector('audio')?.pause();
                  }}
                >
                  <summary>Xem chi tiết{audio ? ' và nghe thử' : ''}</summary>
                  {audio && (
                    <audio controls preload="none" src={audio} aria-label={'Nghe câu ' + number} />
                  )}
                  {text && <div>{text}</div>}
                  {q.options.map((o) => (
                    <div key={o.optionCode}>
                      {o.optionCode}. {o.optionText}
                    </div>
                  ))}
                </details>
              </>
            )}
          </div>
        </div>
        {actions}
      </li>
    );
  }
  return (
    <>
      {Array.from(sections, ([id, items], index) => {
        if (!id) return <ol key="individual">{items.map(renderRow)}</ol>;
        const result = content.data?.groups.get(id);
        const group = result?.status === 'fulfilled' ? result.value : undefined;
        const part = items[0].ref.part;
        const title =
          part === 3
            ? 'Hội thoại'
            : part === 4
              ? 'Bài nói'
              : part === 6
                ? 'Đoạn văn'
                : group?.type === 'TRIPLE_PASSAGE'
                  ? 'Đoạn ba'
                  : group?.type === 'DOUBLE_PASSAGE'
                    ? 'Đoạn đôi'
                    : 'Bài đọc';
        const snippet =
          group?.transcript ||
          group?.passageText ||
          group?.assets.find((a) => a.kind === 'TEXT')?.content ||
          group?.instruction;
        const images = group?.assets.filter((a) => a.kind === 'IMAGE' && a.url);
        const total = group?.questionIds.length;
        return (
          <section className={styles.bankGroup} key={id} aria-label={'Nhóm ' + (index + 1)}>
            <div className={styles.groupIntro}>
              <h3>
                Nhóm {index + 1} · {title}{' '}
                <span>
                  {total ?? items.length} câu{total == null ? ' trên trang' : ''}
                </span>
              </h3>
              {total != null && items.length < total && (
                <small>
                  Đang hiển thị {items.length}/{total} câu trong nhóm
                </small>
              )}
              {group ? (
                <details
                  onToggle={(e) => {
                    if (!e.currentTarget.open)
                      e.currentTarget.querySelectorAll('audio').forEach((a) => a.pause());
                  }}
                >
                  <summary>
                    {snippet && <p>{snippet}</p>}
                    {images?.length ? (
                      <span className={styles.thumbnails}>
                        {images.map((a, i) => (
                          // eslint-disable-next-line @next/next/no-img-element -- API media preview
                          <img
                            key={a.orderNo}
                            src={a.url!}
                            alt={'Tài liệu ' + (i + 1)}
                            loading="lazy"
                          />
                        ))}
                      </span>
                    ) : null}
                    <span className={styles.groupLink}>
                      {part <= 4 && group.audioUrl ? 'Nghe và xem lời thoại' : 'Xem đầy đủ tài liệu'}
                    </span>
                  </summary>
                  <div className="cms-test-question">
                    <GroupContent group={group} />
                  </div>
                </details>
              ) : content.loading ? (
                <p>Đang tải nội dung nhóm…</p>
              ) : (
                <button type="button" onClick={content.reload}>
                  Tải lại nội dung nhóm
                </button>
              )}
            </div>
            <ol>{items.map(renderRow)}</ol>
          </section>
        );
      })}
    </>
  );
}
