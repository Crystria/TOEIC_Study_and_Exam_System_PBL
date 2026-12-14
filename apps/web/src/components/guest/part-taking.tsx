'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  partContent,
  type GuestExam,
  type GuestExamResult,
} from '../../lib/integration/guest-part-taking';
import { ExamAudio } from '../exams/exam-audio';
import { ExamImage, ExamPassage } from '../exams/exam-passage';
import { LessonMarkdown } from '../learning/lesson-markdown';
import { Progress } from '../ui/feedback';
import { Icon } from '../ui/icon';
import { Confirmation } from './flashcard-controls';
import { usePartSession } from './part-taking-session';
import '@/styles/guest-part-taking.css';

type Content = ReturnType<typeof partContent>;

function QuestionMaterial({
  question,
  group,
  part,
}: {
  question: Content['questions'][number];
  group?: Content['groups'][number];
  part: number;
}) {
  const material = group && (group.passage || group.assets.some((a) => a.kind !== 'AUDIO'));
  return (
    <>
      {group?.instruction && (
        <p className="part-instruction" lang="en">
          {group.instruction}
        </p>
      )}
      {group && material && (
        <div
          key={group.id}
          className="part-passage reference-exam-passage"
          role="region"
          aria-label="Tài liệu của nhóm câu hỏi"
          tabIndex={0}
          lang="en"
        >
          <ExamPassage groupId={group.id} passage={group.passage} assets={group.assets} />
        </div>
      )}
      {question.imageUrl && (
        <ExamImage
          key={question.imageUrl}
          className="part-photo"
          src={question.imageUrl}
          alt={'Hình câu ' + question.orderNo}
        />
      )}
      <div className="part-prompt">
        {part <= 2 ? (
          part === 1 ? (
            'Nghe và chọn câu mô tả đúng nhất về bức ảnh.'
          ) : (
            'Nghe và chọn câu trả lời phù hợp nhất.'
          )
        ) : part === 6 ? (
          'Chọn đáp án cho chỗ trống (' + question.orderNo + ').'
        ) : (
          <div lang="en">
            <LessonMarkdown
              content={question.questionText}
              idPrefix={'question-' + question.questionId + '-'}
            />
          </div>
        )}
      </div>
    </>
  );
}

export function GuestPartTaking({
  exam,
  title,
  onResult,
  onExpire,
}: {
  exam: GuestExam;
  title: string;
  onResult: (result: GuestExamResult) => void;
  onExpire: () => void;
}) {
  const { questions, groups, tracks } = useMemo(() => partContent(exam), [exam]);
  const { seconds, locked, choices, select, submission, submit, draft, draftError, retryDraft } =
    usePartSession(exam, onResult, onExpire);
  const [position, setPosition] = useState(0);
  const [flags, setFlags] = useState(new Set<string>());
  const [confirming, setConfirming] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const currentStep = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const question = questions[position];
  const { questionId } = question;
  const last = position === questions.length - 1;
  const { part } = exam;
  const blank = questions.length - choices.size;

  useEffect(() => {
    if (submission.state === 'taking') {
      heading.current?.focus({ preventScroll: true });
      currentStep.current?.scrollIntoView({ block: 'nearest' });
      window.scrollTo(0, 0);
    } else if (submission.state === 'failed') {
      status.current?.focus({ preventScroll: true });
      status.current?.scrollIntoView({ block: 'center' });
    }
  }, [position, submission.state]);

  function flag() {
    setFlags((current) => {
      const next = new Set(current);
      if (current.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }

  return (
    <section className="landing-wrap part-taking">
      <div className="part-taking-bar">
        <div>
          <p>{title}</p>
          <h1>
            Part {part} · {part <= 4 ? 'Listening' : 'Reading'}
          </h1>
        </div>
        <div
          className="part-timer"
          data-urgent={seconds <= 60}
          role="timer"
          aria-label="Thời gian còn lại"
        >
          <Icon name="clock" />
          {String(Math.floor(seconds / 60)).padStart(2, '0')}:
          {String(seconds % 60).padStart(2, '0')}
        </div>
      </div>
      <Progress value={choices.size} max={questions.length} label="Tiến độ làm bài" />
      {submission.state === 'sending' && (
        <div className="part-submit-status" role="status">
          {seconds === 0 ? 'Đã hết giờ. Đang chấm bản nháp cuối cùng đã lưu…' : 'Đang gửi bài…'}
        </div>
      )}
      {submission.state === 'failed' && (
        <div className="part-submit-error landing-panel" role="alert" ref={status} tabIndex={-1}>
          <p>
            {seconds === 0 ? 'Đã hết giờ. ' : ''}Chưa nhận được kết quả. {submission.message}
          </p>
          <button className="landing-btn" type="button" onClick={submit}>
            <Icon name="refresh" />
            Thử nộp lại
          </button>
        </div>
      )}
      <div className="part-taking-layout">
        <article className="landing-panel part-paper">
          <div className="part-question-heading">
            <h2 ref={heading} tabIndex={-1} aria-live="polite">
              Câu {question.orderNo}
            </h2>
            <button
              type="button"
              className="part-flag"
              disabled={locked}
              aria-pressed={flags.has(questionId)}
              onClick={flag}
            >
              <Icon name="bookmark" width="18" height="18" />
              {flags.has(questionId) ? 'Đã đánh dấu' : 'Đánh dấu'}
            </button>
          </div>
          {tracks.length > 0 && (
            <ExamAudio
              tracks={tracks}
              label={'bài nghe Part ' + part}
              visible
              locked={locked || confirming}
            />
          )}
          <QuestionMaterial
            question={question}
            group={groups.find((entry) => entry.id === question.groupId)}
            part={part}
          />
          <fieldset className="part-options" disabled={locked}>
            <legend className="sr-only">Đáp án câu {question.orderNo}. Chọn lại để bỏ chọn.</legend>
            {question.options.map(({ optionCode, optionText }) => (
              <button
                key={optionCode}
                type="button"
                className="part-option"
                data-code={optionCode}
                aria-pressed={choices.get(questionId) === optionCode}
                onClick={() => select(questionId, optionCode)}
              >
                <span>{optionCode}</span>
                {part <= 2 ? 'Phương án ' + optionCode : <span lang="en">{optionText}</span>}
              </button>
            ))}
          </fieldset>
          <p className="part-tip">Chọn lại một đáp án để bỏ chọn.</p>
          {!locked && draft === 'failed' && (
            <div className="part-draft" role="alert" data-state={draft}>
              <p>Chưa lưu được thay đổi. {draftError}</p>
              <button type="button" className="landing-link" onClick={retryDraft}>
                <Icon name="refresh" />
                Thử lưu lại
              </button>
            </div>
          )}
          <div className="part-controls">
            <button
              type="button"
              className="landing-btn landing-outline"
              disabled={locked || !position}
              onClick={() => setPosition(position - 1)}
            >
              <Icon name="chevron" />
              Câu trước
            </button>
            <button
              type="button"
              className="landing-btn"
              disabled={locked}
              aria-haspopup={last ? 'dialog' : undefined}
              onClick={() => (last ? setConfirming(true) : setPosition(position + 1))}
            >
              {last ? 'Nộp bài' : 'Câu tiếp'}
              <Icon name={last ? 'check' : 'chevron'} />
            </button>
          </div>
        </article>
        <aside className="landing-panel part-side">
          <h2>Danh sách câu hỏi</h2>
          <p aria-live="polite">
            Đã trả lời {choices.size} / {questions.length} câu
          </p>
          <nav className="part-map" aria-label="Điều hướng câu hỏi">
            {questions.map(({ questionId: id, orderNo }, index) => (
              <button
                key={id}
                ref={position === index ? currentStep : null}
                type="button"
                disabled={locked}
                aria-label={
                  'Câu ' +
                  orderNo +
                  (choices.has(id) ? ', đã trả lời' : ', chưa trả lời') +
                  (flags.has(id) ? ', đã đánh dấu' : '')
                }
                aria-current={position === index ? 'step' : undefined}
                data-answered={choices.has(id)}
                data-flagged={flags.has(id)}
                onClick={() => setPosition(index)}
              >
                {orderNo}
              </button>
            ))}
          </nav>
          <div className="part-legend">
            <span>Đã chọn</span>
            <span>Chưa chọn</span>
            <span>Đánh dấu</span>
          </div>
          <button
            type="button"
            disabled={locked}
            className="landing-btn part-submit"
            aria-haspopup="dialog"
            onClick={() => setConfirming(true)}
          >
            Nộp bài
            <Icon name="check" />
          </button>
          {!locked && draft !== 'failed' && (
            <div className="part-draft" role="status" data-state={draft}>
              {draft === 'pending' && 'Đang lưu nháp…'}
              {draft === 'saved' && (
                <>
                  <Icon name="check" width="16" height="16" />
                  Đã lưu nháp
                </>
              )}
            </div>
          )}
          <p>Hết giờ, hệ thống sẽ chấm bản nháp cuối cùng đã lưu.</p>
        </aside>
      </div>
      <p className="part-taking-note">Tiến độ sẽ mất khi tải lại hoặc rời trang.</p>
      {confirming && !locked && (
        <Confirmation
          title="Xác nhận nộp bài"
          icon="clipboard"
          label="Xác nhận nộp"
          cancel="Tiếp tục làm bài"
          onClose={() => setConfirming(false)}
          onConfirm={submit}
        >
          Bạn đã trả lời {choices.size}/{questions.length} câu. Còn{' '}
          <strong>{blank} câu bỏ trống</strong>. Sau khi nộp, bạn không thể sửa đáp án.
        </Confirmation>
      )}
    </section>
  );
}
