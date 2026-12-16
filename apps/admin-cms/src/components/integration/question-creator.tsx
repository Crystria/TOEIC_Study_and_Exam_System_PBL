'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { bankApi, emptyQuestion } from '../../lib/integration/content-api';
import { groupContentErrors, groupTypeSuggestions } from '../../lib/questions/group-draft';
import { failureMessage, mutationOutcomeUnknown } from '../../../../web/src/lib/integration/client';
import {
  uploadMedia,
  validateMediaFile,
  type PendingUpload,
} from '../../../../web/src/components/integration/media-upload';
import { Icon } from '../../../../web/src/components/ui/icon';
import s from './question-creator.module.css';

const parts = [
  ['Mô tả hình ảnh', '6 câu/đề · 4 đáp án A–D · ảnh + audio'],
  ['Hỏi – đáp', '25 câu/đề · 3 đáp án A–C · audio'],
  ['Hội thoại ngắn', '39 câu/đề (13 nhóm × 3 câu) · 4 đáp án · audio hội thoại'],
  ['Bài nói ngắn', '30 câu/đề (10 nhóm × 3 câu) · 4 đáp án · audio bài nói'],
  ['Điền vào câu', '30 câu/đề · 4 đáp án · 1 câu có chỗ trống'],
  ['Điền vào đoạn văn', '16 câu/đề (4 đoạn × 4 câu) · 4 đáp án'],
  ['Đọc hiểu', '54 câu/đề · đoạn đơn / đôi / ba · 2–5 câu mỗi nhóm'],
];
type ExamTarget = {
  part: number;
  select: (part: number) => void;
  remaining: number[];
  busy: boolean;
  setBusy: (busy: boolean) => void;
  close: () => void;
  add: (ids: string[], more: boolean, reused: boolean) => void;
};
export function QuestionCreator({
  initial,
  cancel,
  exam,
}: {
  initial: number;
  cancel: string;
  exam?: ExamTarget;
}) {
  const [localPart, choose] = useState(initial),
    [saving, setSaving] = useState(false);
  const {
    part,
    select: setPart,
    busy,
    setBusy,
  } = exam ?? { part: localPart, select: choose, busy: saving, setBusy: setSaving };
  return (
    <div className={s.page}>
      <header>
        <div>
          <h1>Thêm câu hỏi</h1>
          <p>Mỗi Part có biểu mẫu riêng theo cấu trúc đề TOEIC</p>
        </div>
        <small>CONTENT_ADMIN</small>
      </header>
      <nav aria-label="Chọn Part">
        {parts.map((_, i) => (
          <button
            key={i}
            disabled={busy}
            aria-pressed={part === i + 1}
            onClick={() => setPart(i + 1)}
          >
            Part {i + 1}
          </button>
        ))}
      </nav>
      <div className={s.note}>
        <strong>
          Part {part} · {parts[part - 1][0]}
        </strong>{' '}
        {parts[part - 1][1]}
      </div>
      {parts.map((_, i) => (
        <div
          key={i}
          hidden={part !== i + 1}
          ref={(node) => {
            if (node?.hidden) node.querySelector('audio')?.pause();
          }}
        >
          <PartForm part={i + 1} busy={busy} setBusy={setBusy} cancel={cancel} exam={exam} />
        </div>
      ))}
    </div>
  );
}
function Upload({
  documentIndex,
  audio = false,
  required = false,
  label,
}: {
  documentIndex?: number;
  audio?: boolean;
  required?: boolean;
  label: string;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [failed, setFailed] = useState(false);
  const issue = file ? validateMediaFile(file, audio ? 'AUDIO' : 'IMAGE') : null;
  useEffect(() => {
    if (!file || issue) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, issue]);
  const picker = (
    <input
      ref={fileInput}
      type="file"
      aria-label={label}
      required={required}
      name={documentIndex != null ? 'image' + documentIndex : audio ? 'AUDIO' : 'IMAGE'}
      accept={audio ? '.mp3' : '.jpg,.jpeg,.png'}
      onChange={(e) => {
        setPreview('');
        setFailed(false);
        setFile(e.target.files?.[0]);
      }}
    />
  );
  if (audio)
    return (
      <div className={s.audioCard}>
        <div className={s.audioRow}>
          <div className={s.audioInfo}>
            <Icon name="headphones" />
            <div>
              <strong>{label}</strong>
              <small title={file?.name}>
                {file?.name || 'MP3 · tối đa 5 MB'}
                {!file && required && ' · Bắt buộc'}
              </small>
            </div>
          </div>
          <label className={s.audioPicker}>
            {file ? 'Đổi tệp' : 'Chọn tệp'}
            {picker}
          </label>
        </div>
        {(issue || failed) && (
          <small role="alert">{issue || 'Không phát được audio. Hãy chọn tệp MP3 khác.'}</small>
        )}
        {preview && !failed && (
          <audio
            key={preview}
            className={s.previewAudio}
            controls
            preload="metadata"
            aria-label={`Nghe thử ${label}`}
            src={preview}
            onError={() => setFailed(true)}
          />
        )}
      </div>
    );
  return (
    <>
      {' '}
      <label className={s.upload}>
        {preview && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element -- Local object URL before upload.
          <img
            className={s.previewImage}
            src={preview}
            alt={`Xem trước ${label}`}
            onError={() => setFailed(true)}
          />
        ) : (
          <span>⬆</span>
        )}
        {label}
        {(issue || failed) && (
          <small role="alert">{issue || 'Không đọc được ảnh. Hãy chọn ảnh khác.'}</small>
        )}
        <small>
          {file?.name || 'JPG/PNG · tối đa 2 MB'}
          {file ? ' · Nhấn để đổi ảnh' : required ? ' · Bắt buộc' : ''}
        </small>
        {picker}
      </label>
      {documentIndex != null && file && (
        <button
          type="button"
          className={s.removeImage}
          onClick={() => {
            if (fileInput.current) fileInput.current.value = '';
            setFile(undefined);
            setPreview('');
            setFailed(false);
          }}
        >
          Gỡ ảnh đoạn {documentIndex + 1}
        </button>
      )}
    </>
  );
}
function PartForm({
  exam,
  part,
  busy,
  setBusy,
  cancel,
}: {
  part: number;
  exam?: ExamTarget;
  busy: boolean;
  setBusy: (v: boolean) => void;
  cancel: string;
}) {
  const [docs, setDocs] = useState(1),
    [size, setSize] = useState(3),
    [version, reset] = useState(0),
    [preview, setPreview] = useState<Record<string, string>>({}),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [blocked, setBlocked] = useState(false),
    [created, setCreated] = useState('');
  const savedIds = useRef<string[]>([]);
  const pending = useRef<Array<{ kind: 'AUDIO' | 'IMAGE'; upload: PendingUpload }>>([]),
    lock = useRef(false);
  const listening = part === 3 || part === 4,
    group = listening || part >= 6,
    count = part === 7 ? size : part === 6 ? 4 : listening ? 3 : 1;
  const heading = part === 3 ? 'Hội thoại' : 'Bài nói';
  const url = (id: string) => (group ? '/groups/' : '/questions/') + encodeURIComponent(id);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current || blocked) return;
    if (exam && count > exam.remaining[part - 1])
      return setError(
        'Part này chỉ còn ' +
          exam.remaining[part - 1] +
          ' chỗ. Hãy điều chỉnh số câu trước khi lưu.',
      );
    const more = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'more';
    const data = new FormData(e.currentTarget);
    const get = (name: string) => String(data.get(name) ?? '').trim();
    setError('');
    setNotice('');
    let id = created;
    let reused = false;
    lock.current = true;
    setBusy(true);
    try {
      if (!id) {
        if (part <= 4 && !get('script')) return setError('Nhập nội dung audio.');
        pending.current = [];
        for (const kind of ['AUDIO', 'IMAGE'] as const) {
          const file = data.get(kind);
          if (file instanceof File && file.name) {
            const issue = validateMediaFile(file, kind);
            if (issue) return setError(issue);
            pending.current.push({ kind, upload: { file, key: crypto.randomUUID() } });
          }
        }
        const questions = Array.from({ length: count }, (_, i) => {
          const q = emptyQuestion(part);
          return {
            ...q,
            questionText: get('stem' + i) || (part === 6 ? '[' + (131 + i) + ']' : ''),
            correctOption: get('key' + i),
            transcript: group ? null : get('script') || null,
            explanation: get('explain' + i) || null,
            options: q.options.map((o) => ({ ...o, optionText: get(i + o.optionCode) })),
          };
        });
        if (
          questions.some(
            (q) => q.options.some((o) => !o.optionText) || (!q.questionText && part > 2),
          )
        )
          return setError('Nhập đầy đủ câu hỏi và đáp án.');
        if (part === 5 && !questions[0].questionText.includes('___'))
          return setError('Dùng ___ để đánh dấu chỗ trống.');
        if (group) {
          const passages = Array.from({ length: docs }, (_, i) => get('text' + i));

          if (part === 7) {
            for (const [i, passage] of passages.entries()) {
              const file = data.get('image' + i);
              if (file instanceof File && file.name) {
                const issue = validateMediaFile(file, 'IMAGE');
                if (issue) return setError('Đoạn ' + (i + 1) + ': ' + issue);
                pending.current.push({
                  kind: 'IMAGE',
                  upload: { file, key: crypto.randomUUID(), assetOrder: 2 * i + 2 },
                });
              } else if (!passage) return setError('Đoạn ' + (i + 1) + ' cần văn bản hoặc ảnh.');
            }
          }
          const withImages = part === 7 && pending.current.length > 0;
          const input = {
            part,
            type: groupTypeSuggestions[part][docs - 1],
            instruction: '',
            transcript: get('script'),
            passageText:
              part === 6
                ? passages[0].replace(/\[13([1-4])\]/g, '[[$1]]')
                : withImages
                  ? ''
                  : passages.join('\n\n'),
            assets: withImages
              ? passages.flatMap((content, i) =>
                  content ? [{ kind: 'TEXT', content, storageKey: null, orderNo: i * 2 + 1 }] : [],
                )
              : [],
          };
          const issues = groupContentErrors(input, count, { pendingImage: withImages });
          if (issues.length)
            return setError(
              part === 6
                ? 'Đánh dấu đủ [131], [132], [133], [134], mỗi vị trí một lần.'
                : issues.join(' '),
            );
          const result = await bankApi.saveGroup(input, questions);
          if (exam && result.reused && !result.isComplete)
            return setError(
              'Nội dung đã có trong ngân hàng nhưng chưa đầy đủ. Hãy hoàn thiện bản cũ trước khi thêm vào đề.',
            );
          reused = result.reused;
          id = result.id;
          savedIds.current = result.questionIds;
        } else {
          const result = await bankApi.saveQuestion(questions[0]);
          if (exam && result.reused && !result.isComplete)
            return setError(
              'Nội dung đã có trong ngân hàng nhưng chưa đầy đủ. Hãy hoàn thiện bản cũ trước khi thêm vào đề.',
            );
          reused = result.reused;
          id = result.id;
          savedIds.current = [id];
        }
        if (reused) pending.current = [];
        setCreated(id);
      }
      while (pending.current.length) {
        const { kind, upload } = pending.current[0];
        await uploadMedia(group ? 'question-groups' : 'questions', id, kind, upload);
        pending.current.shift();
      }
      if (exam) {
        if (savedIds.current.length !== count) {
          setBlocked(true);
          return setError('Đã lưu nhưng chưa xác nhận đủ câu. Kiểm tra ngân hàng câu hỏi.');
        }
        exam.add(savedIds.current, more, reused);
      } else if (!more) {
        window.location.assign(url(id));
        return;
      }
      setCreated('');
      reset((v) => v + 1);
      setPreview({});
      setNotice(
        reused
          ? 'Đã dùng lại nội dung có sẵn trong ngân hàng.'
          : group
            ? 'Đã lưu nhóm câu hỏi.'
            : 'Đã lưu câu hỏi.',
      );
      if (!exam) window.scrollTo(0, 0);
    } catch (err) {
      setError((id ? 'Đã tạo nội dung nhưng chưa tải xong tệp. ' : '') + failureMessage(err));
      if (!id && mutationOutcomeUnknown(err)) setBlocked(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const answers = (i: number) => (
    <div
      className={s.answers}
      data-cols={part === 2 || listening ? 1 : part === 7 || (part === 6 && i < 3) ? 4 : 2}
    >
      {(part === 2 ? 'ABC' : 'ABCD').split('').map((letter) => (
        <div key={letter}>
          <label>
            <input required type="radio" name={'key' + i} value={letter} />
            {letter}
          </label>
          <input
            required
            aria-label={'Đáp án ' + letter + ' câu ' + (i + 1)}
            name={i + letter}
            placeholder={'Đáp án ' + letter}
          />
        </div>
      ))}
    </div>
  );
  const explanation = (
    <label>
      Giải thích đáp án
      <textarea name="explain0" rows={5} />
    </label>
  );
  const script = (
    <label>
      Nội dung {listening ? heading.toLowerCase() : 'audio'}{' '}
      {part === 2 ? '(câu hỏi + 3 phản hồi)' : '(script)'}
      <textarea required name="script" rows={listening ? 4 : part === 2 ? 9 : 5} />
    </label>
  );
  return (
    <form
      onSubmit={submit}
      onChange={(e) => {
        setNotice('');
        if (part === 5)
          setPreview(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>);
      }}
    >
      {notice && <p role="status">{notice}</p>}
      <fieldset
        key={version}
        disabled={busy || blocked || !!created}
        className={s.grid}
        data-part={part}
      >
        {part <= 2 && (
          <>
            <section>
              <h2>{part === 1 ? 'Hình ảnh & âm thanh' : 'Âm thanh'}</h2>
              <p>Audio và nội dung câu hỏi</p>
              {part === 1 && <Upload required label="Ảnh câu hỏi" />}
              <Upload required audio label="Audio riêng của câu" />
              {script}
            </section>
            <section>
              <h2>Đáp án ({part === 1 ? '4 lựa chọn' : '3 lựa chọn A–C'})</h2>
              <p>Điền đáp án và chọn đáp án đúng</p>

              {answers(0)}

              {explanation}
            </section>
          </>
        )}
        {listening && (
          <section>
            <h2>{heading}</h2>
            <p>Audio, script và hình ảnh tùy chọn</p>
            <div className={s.media}>
              <Upload
                required
                audio
                label={'Audio chung cho nhóm câu · ' + heading.toLowerCase()}
              />
              {script}
              <Upload label="Ảnh / biểu đồ (tùy chọn)" />
            </div>
          </section>
        )}
        {part === 5 && (
          <>
            <section>
              <h2>Câu hỏi</h2>
              <p>Nội dung, đáp án và giải thích</p>
              <label>
                Câu hỏi (dùng ___ cho chỗ trống)
                <textarea name="stem0" required rows={3} />
              </label>
              {answers(0)}
              {explanation}
            </section>
            <section className={s.preview}>
              <h2>Xem trước (học viên)</h2>
              <p>Giao diện học viên nhìn thấy</p>
              <b>Câu {101 + (exam ? 30 - exam.remaining[4] : 0)}</b>
              <h3>{preview.stem0 || 'Nội dung câu hỏi ___'}</h3>
              {'ABCD'.split('').map((l) => (
                <div key={l} data-selected={preview.key0 === l}>
                  {l}. {preview['0' + l]}
                </div>
              ))}
              {preview.key0 && (
                <aside>
                  Đáp án đúng ({preview.key0}) {preview['0' + preview.key0]}
                </aside>
              )}
            </section>
          </>
        )}
        {part >= 6 && (
          <section>
            <h2>Đoạn văn</h2>
            <p>{part === 6 ? 'Nội dung đoạn văn có chỗ trống' : 'Đoạn văn và hình ảnh'}</p>
            {part === 6 ? (
              <>
                <label>
                  Đoạn văn (đánh dấu [131] đến [134])
                  <textarea required rows={16} name="text0" />
                </label>
              </>
            ) : (
              <>
                <strong>Số đoạn văn</strong>
                <div className={s.chips}>
                  {['Đoạn đơn', 'Đoạn đôi', 'Đoạn ba'].map((v, i) => (
                    <button
                      type="button"
                      key={v}
                      aria-pressed={docs === i + 1}
                      onClick={() => setDocs(i + 1)}
                    >
                      {v}
                    </button>
                  ))}
                </div>
                <p>Mỗi đoạn cần văn bản, ảnh hoặc cả hai.</p>
                {Array.from({ length: docs }, (_, i) => (
                  <div key={i} className={s.document}>
                    <label>
                      Nội dung đoạn văn {i + 1}
                      <textarea
                        rows={5}
                        placeholder="Nhập văn bản hoặc chọn ảnh bên dưới"
                        name={'text' + i}
                      />
                    </label>
                    <Upload documentIndex={i} label={'Ảnh đoạn ' + (i + 1)} />{' '}
                  </div>
                ))}
              </>
            )}
          </section>
        )}
        {group && (
          <section>
            <h2>Nhóm {part === 7 ? '2–5' : count} câu hỏi</h2>
            <p>Điền câu hỏi, 4 đáp án và chọn đáp án đúng</p>
            <div className={listening ? s.trio : s.stack}>
              {Array.from({ length: count }, (_, i) => (
                <article key={i}>
                  <b>
                    {part === 6
                      ? '[' +
                        (131 + i) +
                        '] · ' +
                        (i === 3 ? 'Chọn câu điền vào chỗ trống' : 'Chọn từ / cụm từ')
                      : 'Câu ' +
                        ((part === 3 ? 32 : part === 4 ? 71 : 147) +
                          i +
                          (exam
                            ? [6, 25, 39, 30, 30, 16, 54][part - 1] - exam.remaining[part - 1]
                            : 0))}
                  </b>
                  {part === 6 ? (
                    <textarea
                      name={'stem' + i}
                      rows={2}
                      aria-label={'Nội dung câu hỏi ' + (131 + i)}
                      placeholder="Nội dung câu hỏi (tùy chọn)"
                    />
                  ) : (
                    <input
                      name={'stem' + i}
                      required
                      aria-label={'Câu hỏi ' + (i + 1)}
                      placeholder="Nội dung câu hỏi"
                    />
                  )}
                  {answers(i)}
                </article>
              ))}
            </div>
            {part === 7 && (
              <div className={s.chips}>
                {size < 5 && (
                  <button type="button" onClick={() => setSize(size + 1)}>
                    + Thêm câu hỏi con
                  </button>
                )}
                {size > 2 && (
                  <button type="button" onClick={() => setSize(size - 1)}>
                    Bỏ câu cuối
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {blocked && <p>Chưa xác định kết quả lưu. Kiểm tra danh sách trước khi tạo lại.</p>}
      <footer>
        {created && !exam && <Link href={url(created)}>Mở nội dung đã tạo</Link>}
        {exam ? (
          <button type="button" disabled={busy} onClick={exam.close}>
            Hủy
          </button>
        ) : (
          <Link href={cancel}>Hủy</Link>
        )}
        <button disabled={busy || blocked} value="more">
          Lưu & thêm câu tiếp
        </button>
        <button disabled={busy || blocked} value="save">
          {busy ? 'Đang lưu…' : created ? 'Thử tải lại tệp' : 'Lưu câu hỏi'}
        </button>
      </footer>
    </form>
  );
}
