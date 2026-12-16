'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { failureMessage } from '../../../../web/src/lib/integration/client';
import type {
  ParsedVocabularyWorkbook,
  VocabularyWorkbookIssue,
} from '../../lib/integration/vocabulary-excel';
import { VocabularyTopicPicker, type VocabularyTopicOption } from './vocabulary-topic-picker';

type WorkbookAttempt = {
  fileName: string;
  workbook: ParsedVocabularyWorkbook;
  topic: VocabularyTopicOption;
};
export type WorkbookStageResult = { addedCount: number; issues: VocabularyWorkbookIssue[] };
type ImportStatus =
  | { kind: 'working'; message: string }
  | ({ kind: 'done'; fileName: string; sheetName: string } & WorkbookStageResult)
  | { kind: 'error'; message: string; retry?: WorkbookAttempt };

export function VocabularyWorkbookImport({
  addAction,
  endActions,
  disabled,
  onBusyChange,
  onStage,
  fixedTopic,
  topicOptions,
  workspace = false,
}: {
  addAction?: ReactNode;
  endActions?: ReactNode;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onStage: (
    workbook: ParsedVocabularyWorkbook,
    fileName: string,
    topic: VocabularyTopicOption,
  ) => Promise<WorkbookStageResult>;
  fixedTopic?: VocabularyTopicOption;
  topicOptions?: readonly VocabularyTopicOption[];
  workspace?: boolean;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const topicField = useRef<HTMLFieldSetElement>(null);
  const lock = useRef(false);
  const reportTitleId = useId();
  const topicErrorId = useId();
  const [topic, setTopic] = useState<VocabularyTopicOption>();
  const [topicInvalid, setTopicInvalid] = useState(false);
  const [status, setStatus] = useState<ImportStatus>();
  const [downloadError, setDownloadError] = useState('');
  const busy = status?.kind === 'working';
  const destination = fixedTopic ?? topic;

  function requireTopic() {
    setTopicInvalid(true);
    topicField.current?.querySelector('input')?.focus();
  }

  async function run(next: File | WorkbookAttempt) {
    if (disabled || lock.current) return;
    lock.current = true;
    onBusyChange?.(true);
    let attempt: WorkbookAttempt | undefined;
    try {
      if ('workbook' in next) {
        attempt = next;
      } else {
        if (!destination) {
          requireTopic();
          return;
        }
        setStatus({ kind: 'working', message: `Đang đọc ${next.name}…` });
        const { parseVocabularyWorkbook } = await import('../../lib/integration/vocabulary-excel');
        attempt = {
          fileName: next.name,
          workbook: await parseVocabularyWorkbook(next),
          topic: destination,
        };
      }
      const { fileName, workbook } = attempt;
      setStatus({ kind: 'working', message: 'Đang kiểm tra từ vựng trong kho…' });
      const staged = workbook.rows.length
        ? await onStage(workbook, fileName, attempt.topic)
        : { addedCount: 0, issues: [] };
      setStatus({
        kind: 'done',
        fileName,
        sheetName: workbook.sheetName,
        addedCount: staged.addedCount,
        issues: [...workbook.issues, ...staged.issues].sort((a, b) => a.rowNumber - b.rowNumber),
      });
    } catch (error) {
      setStatus({
        kind: 'error',
        message: failureMessage(error),
        retry: attempt,
      });
    } finally {
      lock.current = false;
      onBusyChange?.(false);
    }
  }

  async function downloadTemplate() {
    setDownloadError('');
    try {
      const { createVocabularyWorkbookTemplate, vocabularyWorkbookMimeType } =
        await import('../../lib/integration/vocabulary-excel');
      const url = URL.createObjectURL(
        new Blob([createVocabularyWorkbookTemplate()], { type: vocabularyWorkbookMimeType }),
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = 'mau-nhap-tu-vung.xlsx';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setDownloadError(failureMessage(error));
    }
  }

  const retry = status?.kind === 'error' ? status.retry : undefined;
  const report =
    status?.kind === 'done'
      ? status
      : retry?.workbook.issues.length
        ? {
            fileName: retry.fileName,
            sheetName: retry.workbook.sheetName,
            issues: retry.workbook.issues,
          }
        : undefined;
  return (
    <div className={workspace ? 'vw-api-workbook' : undefined}>
      {!fixedTopic && (
        <fieldset
          ref={topicField}
          disabled={disabled || busy}
          className="cms-vocabulary-import-topic"
        >
          <VocabularyTopicPicker
            label="Chủ đề cho tệp Excel"
            value={topic?.id ?? ''}
            change={(id, title) => {
              setTopic(id ? { id, title: title ?? '' } : undefined);
              setTopicInvalid(false);
            }}
            invalid={topicInvalid}
            describedBy={topicInvalid ? topicErrorId : undefined}
            options={topicOptions}
          />
          {topicInvalid && (
            <p id={topicErrorId} role="alert" className="api-error">
              Vui lòng chọn chủ đề trước khi nhập từ Excel.
            </p>
          )}
        </fieldset>
      )}
      <div className="api-actions">
        {addAction}
        <button
          className={workspace ? 'vw-secondary' : undefined}
          type="button"
          disabled={disabled || busy}
          onClick={() => {
            if (destination) picker.current?.click();
            else requireTopic();
          }}
        >
          Nhập từ Excel
        </button>
        <button
          className={workspace ? 'vw-secondary' : undefined}
          type="button"
          onClick={() => void downloadTemplate()}
        >
          Tải mẫu Excel
        </button>
        {retry && (
          <button
            className={workspace ? 'vw-secondary' : undefined}
            type="button"
            disabled={disabled}
            onClick={() => void run(retry)}
          >
            Thử kiểm tra lại
          </button>
        )}
        <input
          ref={picker}
          hidden
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={disabled || busy}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void run(file);
          }}
        />
        {endActions && <div className="cms-vocabulary-toolbar-end">{endActions}</div>}
      </div>
      {downloadError && (
        <p role="alert" className="api-error">
          {downloadError}
        </p>
      )}
      {status?.kind === 'working' && <p role="status">{status.message}</p>}
      {status?.kind === 'error' && (
        <p role="alert" className="api-error">
          {status.message}
        </p>
      )}
      {report && (
        <section
          className="api-card cms-vocabulary-workbook-report"
          aria-labelledby={reportTitleId}
        >
          <h2 id={reportTitleId}>Kết quả nhập Excel</h2>
          <p className="cms-vocabulary-workbook-source">
            {report.fileName} · Trang tính {report.sheetName}
          </p>
          {status?.kind === 'done' && (
            <p role="status">
              {status.addedCount
                ? `Đã đưa ${status.addedCount.toLocaleString('vi-VN')} dòng hợp lệ vào hàng chờ.`
                : 'Không có dòng hợp lệ được đưa vào hàng chờ.'}
              {report.issues.length > 0 &&
                ` Đã bỏ qua ${report.issues.length.toLocaleString('vi-VN')} dòng.`}
            </p>
          )}
          {report.issues.length > 0 && (
            <ul role="list" aria-label="Chi tiết dòng bị bỏ qua" tabIndex={0}>
              {report.issues.map(({ rowNumber, message }, index) => (
                <li key={`${rowNumber}-${index}`}>
                  <strong>Dòng {rowNumber}</strong>
                  <span>{message}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
