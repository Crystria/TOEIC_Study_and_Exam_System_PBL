import { useRef, useState } from 'react';
import type { ParsedVocabularyWorkbook } from '../../../../admin-cms/src/lib/integration/vocabulary-excel';
import { duplicateKeys, wordKey, type WordDraft } from '../../lib/learning/personal-word-queue';

const workbook = () => import('../../../../admin-cms/src/lib/integration/vocabulary-excel');
export function PersonalWordExcel({
  single = false,
  queued,
  apply,
  cancel,
}: {
  single?: boolean;
  queued: string[];
  apply: (words: WordDraft[]) => void;
  cancel: () => void;
}) {
  const [selected, setSelected] = useState<number>();
  const picker = useRef<HTMLInputElement>(null);
  const [data, setData] = useState<ParsedVocabularyWorkbook>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download() {
    try {
      const { createVocabularyWorkbookTemplate, vocabularyWorkbookMimeType } = await workbook();
      const url = URL.createObjectURL(
        new Blob([createVocabularyWorkbookTemplate('personal')], {
          type: vocabularyWorkbookMimeType,
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tu-vung-ca-nhan.xlsx';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Không thể tải mẫu. Hãy thử lại.');
    }
  }
  async function read(file: File) {
    setBusy(true);
    setError('');
    setData(undefined);
    setSelected(undefined);
    try {
      const { parseVocabularyWorkbook } = await workbook();
      setData(await parseVocabularyWorkbook(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đọc được tệp Excel.');
    } finally {
      setBusy(false);
    }
  }
  const repeated = duplicateKeys([...queued, ...(data?.rows.map((r) => r.input.word) ?? [])]);
  return (
    <section className="excel-panel">
      <h3>Nhập từ Excel</h3>
      {single && (
        <p>Chọn một dòng để điền vào bốn ô đang sửa. Kiểm tra lại trước khi lưu thay đổi.</p>
      )}
      <p>
        Chọn tệp .xlsx tối đa 4 MiB, 5.000 dòng. Chỉ nhập Từ vựng, Phiên âm, Nghĩa tiếng Việt và Ví
        dụ. Từ loại và định nghĩa tiếng Anh sẽ không được lưu.
      </p>
      <div className="composer-actions">
        <button type="button" onClick={download}>
          Tải mẫu
        </button>
        <input
          hidden
          type="file"
          accept=".xlsx"
          aria-label="Tệp Excel"
          ref={picker}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void read(file);
          }}
        />
        <button
          type="button"
          className="api-primary"
          disabled={busy}
          onClick={() => picker.current?.click()}
        >
          {busy ? 'Đang đọc…' : 'Chọn tệp Excel'}
        </button>
      </div>
      {error && (
        <p role="alert" className="api-error">
          {error}
        </p>
      )}
      {data && (
        <>
          <p role="status">
            <strong>{data.sheetName}</strong> · {data.rows.length} dòng hợp lệ ·{' '}
            {data.issues.length} dòng lỗi
          </p>
          {data.issues.length > 0 && (
            <div className="word-issues">
              {data.issues.map((issue, i) => (
                <p key={i}>
                  Dòng {issue.rowNumber} · {issue.message}
                </p>
              ))}
            </div>
          )}
          {data.rows.length > 0 && (
            <div className="word-table">
              <table aria-label="Xem trước Excel">
                <thead>
                  <tr>
                    {single && <th>Chọn</th>}
                    <th>Dòng</th>
                    <th>Từ vựng</th>
                    <th>Nghĩa tiếng Việt</th>
                    <th>Ví dụ</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map(({ input, rowNumber }, i) => (
                    <tr key={i}>
                      {single && (
                        <td>
                          <input
                            type="radio"
                            name="excelRow"
                            aria-label={`Chọn dòng ${rowNumber} · ${input.word}`}
                            checked={selected === i}
                            onChange={() => setSelected(i)}
                          />
                        </td>
                      )}
                      <td>{rowNumber}</td>
                      <td>
                        <strong>{input.word}</strong>
                        <small>{input.phonetic}</small>
                        {repeated.has(wordKey(input.word)) && (
                          <small className="word-warning">Trùng từ</small>
                        )}
                      </td>
                      <td>{input.definition}</td>
                      <td>{input.example}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <div className="composer-actions">
        <button type="button" onClick={cancel}>
          Hủy nhập
        </button>
        {!!data?.rows.length && (
          <button
            type="button"
            className="api-primary"
            disabled={single && selected === undefined}
            onClick={() =>
              apply(
                data.rows
                  .filter((_, i) => !single || i === selected)
                  .map(({ input }) => ({
                    word: input.word,
                    definition: input.definition,
                    example: input.example ?? '',
                    phonetic: input.phonetic ?? '',
                  })),
              )
            }
          >
            {single ? 'Dùng dòng đã chọn' : `Thêm ${data.rows.length} từ vào hàng chờ`}
          </button>
        )}
      </div>
    </section>
  );
}
