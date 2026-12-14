'use client';

import { useEffect, useRef, useState } from 'react';
import { mutationOutcomeUnknown } from '../../lib/integration/client';
import {
  guestFlashcards,
  guestSessionEnded,
  type GuestDeck,
  type GuestQuiz,
} from '../../lib/integration/guest-flashcards';
import { Progress } from '../ui/feedback';
import { Icon } from '../ui/icon';
import { VocabularyQuizOptions } from '../ui/vocabulary-quiz-questions';
import { Confirmation, Pronunciation, useGuestExpiry } from './flashcard-controls';

export function FlashcardQuiz({
  deck,
  quiz,
  onResult,
  onExpire,
}: {
  deck: GuestDeck;
  quiz: GuestQuiz;
  onResult: (score: number) => void;
  onExpire: () => void;
}) {
  const [position, setPosition] = useState(0);
  const [choices, setChoices] = useState(new Map<string, string>());
  const [confirming, setConfirming] = useState(false);
  const [locked, setLocked] = useState(false);
  useGuestExpiry(deck.expiresAt, confirming || locked, onExpire);
  const heading = useRef<HTMLHeadingElement>(null);
  const current = quiz[position];
  const card = deck.vocabularies.find((item) => item.vocabularyId === current.vocabularyId)!;
  const confirmation = current.prompt !== card.word;
  const last = position === quiz.length - 1;
  const complete = choices.size === quiz.length;
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [position]);

  async function submit() {
    try {
      onResult(await guestFlashcards.submit(deck.sessionId, quiz, choices));
    } catch (cause) {
      // A lost response may already have committed this exact submission.
      if (mutationOutcomeUnknown(cause)) setLocked(true);
      if (!guestSessionEnded(cause)) throw cause;
      onExpire();
    }
  }

  function next() {
    if (!last) setPosition(position + 1);
    else if (complete) setConfirming(true);
    else setPosition(quiz.findIndex((item) => !choices.has(item.questionId)));
  }

  return (
    <>
      <div className="guest-between">
        <h1>Quiz · {deck.topic.topicName}</h1>
        <span className="guest-pill">{quiz.length} câu</span>
      </div>
      <Progress value={choices.size} max={quiz.length} label="Tiến độ quiz" />
      <div className="guest-quiz">
        <article className="landing-panel">
          <div className="guest-between">
            <span id="guest-question" className="guest-pill">
              Câu {position + 1} / {quiz.length}
            </span>
            <span>{confirmation ? 'Xác nhận nghĩa' : 'Chọn nghĩa đúng'}</span>
          </div>
          <div className="guest-prompt">
            <h2
              ref={heading}
              tabIndex={-1}
              lang={confirmation ? undefined : 'en'}
              aria-describedby="guest-question"
            >
              {current.prompt}
            </h2>
            <Pronunciation key={card.vocabularyId} card={card} />
          </div>
          {!confirmation && card.phonetic && <p>{card.phonetic}</p>}
          <VocabularyQuizOptions
            question={{
              id: current.questionId,
              prompt: current.prompt,
              confirmation,
              options: current.options.map(({ code, text }) => ({ id: code, label: text })),
            }}
            selection={choices.get(current.questionId)}
            onAnswer={(id, code) => setChoices((previous) => new Map(previous).set(id, code))}
            disabled={locked || confirming}
            showCodes
          />
          <div className="guest-between guest-controls">
            <button
              className="landing-btn landing-outline"
              type="button"
              disabled={!position}
              onClick={() => setPosition(position - 1)}
            >
              <Icon name="chevron" className="guest-left" />
              Câu trước
            </button>
            <button
              className="landing-btn"
              type="button"
              onClick={next}
              aria-haspopup={last && complete ? 'dialog' : undefined}
            >
              {!last ? 'Câu tiếp' : complete ? 'Nộp bài' : 'Câu còn trống'}
              <Icon name={!last ? 'chevron' : 'arrow'} />
            </button>
          </div>
        </article>
        <aside className="landing-panel">
          <h2>Danh sách câu hỏi</h2>
          <p aria-live="polite">
            Đã trả lời {choices.size} / {quiz.length} câu
          </p>
          <div className="guest-numbers">
            {quiz.map(({ questionId }, index) => {
              const answered = choices.has(questionId);
              return (
                <button
                  key={questionId}
                  type="button"
                  aria-label={'Câu ' + (index + 1) + (answered ? ', đã trả lời' : ', chưa trả lời')}
                  aria-current={index === position ? 'step' : undefined}
                  data-answered={answered}
                  onClick={() => setPosition(index)}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
          <div className="guest-legend">
            <span>Đã chọn</span>
            <span>Chưa chọn</span>
          </div>
          <button
            type="button"
            className="landing-btn"
            disabled={!complete}
            aria-haspopup="dialog"
            onClick={() => setConfirming(true)}
          >
            {locked ? 'Thử nộp lại' : 'Nộp quiz'}
            <Icon name="check" />
          </button>
          <p>
            {locked
              ? 'Các lựa chọn đã được giữ nguyên để bạn thử nộp lại.'
              : complete
                ? 'Bạn đã trả lời đủ 20 câu.'
                : 'Chọn đáp án cho cả 20 câu để nộp quiz.'}
          </p>
        </aside>
      </div>
      <p className="guest-hint">Tiến độ sẽ mất khi tải lại hoặc rời trang.</p>
      {confirming && (
        <Confirmation
          title="Nộp bài quiz?"
          icon="clipboard"
          label={locked ? 'Thử nộp lại' : 'Xác nhận nộp'}
          cancel={locked ? 'Xem lại lựa chọn' : 'Tiếp tục làm bài'}
          onConfirm={submit}
          onClose={() => setConfirming(false)}
        >
          {locked
            ? 'Các lựa chọn đã được giữ nguyên. Hãy thử lại để nhận kết quả của lượt này.'
            : 'Bạn đã trả lời đủ 20 câu. Sau khi nộp, bạn không thể thay đổi đáp án.'}
        </Confirmation>
      )}
    </>
  );
}
