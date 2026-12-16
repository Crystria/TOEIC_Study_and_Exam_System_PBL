'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { ResourceState, useResource } from '../../../../web/src/components/integration/shared';
import { GatewayError } from '../../../../web/src/lib/integration/client';
import { contentApi } from '../../lib/integration/content-api';
import {
  getVocabularySaveReceipt,
  vocabularyWarehouseHref,
} from '../../lib/integration/vocabulary-save-result';
import { NumberedPagination } from '../ui/numbered-pagination';
import {
  VocabularyWorkspaceHeader,
  VocabularyWorkspaceIcon,
} from '../vocabulary/vocabulary-workspace-ui';

const pageSize = 10;

export function VocabularySaveResults({
  token,
  topicId,
  requestedPage,
  detailHref,
  onPage,
}: {
  token: string;
  topicId?: string;
  requestedPage: string | null;
  detailHref: (id: string) => string;
  onPage: (page: number) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const stored = useResource(`vocabulary-save:${token}`, async () =>
    getVocabularySaveReceipt(token),
  );
  const receipt = stored.data;
  const selectedTopic = receipt ? receipt.topicId : topicId;
  const warehouseHref = vocabularyWarehouseHref(selectedTopic);
  const totalPages = Math.max(1, Math.ceil((receipt?.items.length ?? 0) / pageSize));
  const pageNumber = Number(requestedPage);
  const page = Number.isSafeInteger(pageNumber) ? Math.max(1, Math.min(pageNumber, totalPages)) : 1;
  const from = (page - 1) * pageSize;
  const pageItems = receipt?.items.slice(from, from + pageSize) ?? [];
  const topic = useResource(`vocabulary-save-topic:${selectedTopic ?? ''}`, async (signal) =>
    selectedTopic ? contentApi.read('topics', selectedTopic, signal) : undefined,
  );
  const visibleItems = useResource(
    `vocabulary-save-items:${token}:${page}:${!!receipt}`,
    async (signal) => {
      return Promise.all(
        pageItems.map(async (item) => {
          if (!item.id) return { ...item, detail: null };
          try {
            const detail = await contentApi.read('vocabulary', item.id, signal);
            const available =
              !detail.deleted && (!selectedTopic || detail.fields.topicId === selectedTopic);
            return { ...item, detail: available ? detail : null };
          } catch (error) {
            if (error instanceof GatewayError && error.status === 404) {
              return { ...item, detail: null };
            }
            throw error;
          }
        }),
      );
    },
  );
  const items = visibleItems.data ?? pageItems.map((item) => ({ ...item, detail: null }));

  useEffect(() => {
    heading.current?.focus();
  }, [token]);

  return (
    <div className="vw-workspace vw-api-vocabulary">
      <VocabularyWorkspaceHeader
        kind="vocabulary"
        title="Từ vựng"
        description={selectedTopic ? `Chủ đề ${topic.data?.title ?? 'đã chọn'}` : undefined}
        back={{
          href: warehouseHref,
          label: selectedTopic ? 'Xem toàn bộ chủ đề' : 'Xem toàn bộ Kho từ vựng',
        }}
      />
      <section className="vw-surface vw-api-warehouse" aria-labelledby="vw-saved-warehouse-title">
        <div className="vw-section-heading">
          <h2 id="vw-saved-warehouse-title" ref={heading} tabIndex={-1}>
            Kho từ vựng
          </h2>
        </div>
        <ResourceState {...stored} retry={stored.reload} />
        {!stored.loading && !receipt && (
          <p className="api-state" role="status">
            Kết quả của lượt lưu này đã hết hiệu lực.
          </p>
        )}
        {receipt && (
          <section aria-labelledby="vocabulary-save-result-title">
            <h3 id="vocabulary-save-result-title" className="vw-api-saved-title">
              Từ vừa lưu
            </h3>
            <p role="status" className="api-success">
              Đã thêm {receipt.savedCount ?? receipt.items.length} từ vào Kho từ vựng.
              {selectedTopic &&
                (receipt.savedCount ?? 0) > receipt.items.length &&
                ` Có ${receipt.items.length} từ vừa lưu thuộc chủ đề này.`}
            </p>
            {receipt.warning && (
              <p role="alert" className="api-error">
                {receipt.warning}
              </p>
            )}
            <ResourceState {...visibleItems} retry={visibleItems.reload} />
            <ul className="vw-list" role="list">
              {items.map(({ id, word, listName, detail }) => (
                <li className="vw-list-row" key={id ?? word}>
                  <span className="vw-list-marker" aria-hidden="true">
                    <VocabularyWorkspaceIcon name="book" />
                  </span>
                  <div className="vw-list-copy">
                    <h4 lang="en" className="vw-list-title">
                      {id && (detail || !visibleItems.data) ? (
                        <Link href={detailHref(id)}>{detail?.title ?? word}</Link>
                      ) : (
                        word
                      )}
                    </h4>
                    {listName && <p className="vw-muted">Chủ đề {listName}</p>}
                    {detail && <p>{detail.fields.definition}</p>}
                    {id && !detail && visibleItems.data && (
                      <p className="vw-muted">Từ này hiện nằm ngoài danh sách của chủ đề.</p>
                    )}
                  </div>
                  {!id && (
                    <Link
                      className="vw-api-detail-link"
                      href={`/vocabulary?${new URLSearchParams({ keyword: word })}`}
                    >
                      Tìm trong Kho từ vựng
                      <VocabularyWorkspaceIcon name="chevron-right" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
            {totalPages > 1 && (
              <NumberedPagination page={page} totalPages={totalPages} onPage={onPage} />
            )}
          </section>
        )}
      </section>
    </div>
  );
}
