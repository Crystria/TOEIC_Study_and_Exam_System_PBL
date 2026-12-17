'use client';

import Image from 'next/image';
import { useRef, useEffect, useState } from 'react';
import {
  beginStudy,
  guestFlashcards,
  guestSessionEnded,
  stepStudy,
  type GuestDeck,
  type GuestQuiz,
} from '../../lib/integration/guest-flashcards';
import { MemberAction } from '../home/public-page';
import { VocabularyWordCard } from '../integration/vocabulary-word-card';
import { Progress } from '../ui/feedback';
import { Icon } from '../ui/icon';
import { Confirmation, Pronunciation, useGuestExpiry } from './flashcard-controls';

function CardExample({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  if (text.length <= 200) return <>{text}</>;
  // Imported entries often contain several examples with translations.
  const preview =
    text.slice(0, 200).match(/^.*?\(=Dịch:[^)]*\)/s)?.[0] ??
    text.slice(0, 165).replace(/\s+\S*$/, '') + '…';
  return (
    <>
      {expanded ? text : preview}
      <button
        lang="vi"
        type="button"
        className="guest-example-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        {expanded ? 'Thu gọn' : 'Xem đầy đủ ví dụ'}
      </button>
    </>
  );
}

export function FlashcardStudy({
  deck,
  member,
  onQuiz,
  onExpire,
}: {
  deck: GuestDeck;
  member: boolean;
  onQuiz: (quiz: GuestQuiz) => void;
  onExpire: () => void;
}) {
  const [progress, setProgress] = useState(beginStudy);
  const { position, flipped, finished } = progress;
  const { vocabularies: cards, topic } = deck;
  useGuestExpiry(deck.expiresAt, false, onExpire);
  const card = cards[position];
  const last = position === cards.length - 1;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [position]);

  function step(action: Parameters<typeof stepStudy>[2]) {
    setProgress((current) => stepStudy(cards, current, action));
  }

  async function openQuiz() {
    try {
      onQuiz(await guestFlashcards.quiz(deck, progress));
    } catch (cause) {
      if (!guestSessionEnded(cause)) throw cause;
      onExpire();
    }
  }

  return (
    <>
      <div className="guest-between">
        <h1 ref={heading} tabIndex={-1} aria-describedby="guest-position">
          {topic.topicName}
        </h1>
        <span id="guest-position" className="guest-pill">
          Thẻ {position + 1} / {cards.length}
        </span>
      </div>
      <Progress value={position + 1} max={cards.length} label="Vị trí thẻ" />
      <div className="guest-card">
        <div aria-live="polite" aria-atomic="true">
          <VocabularyWordCard
            key={card.vocabularyId}
            flipped={flipped}
            onFlip={() => step('flip')}
            word={{
              word: card.word,
              meaning: card.definition,
              pronunciation: card.phonetic ?? null,
              example: card.example && <CardExample text={card.example} />,
              englishDefinition: card.englishDefinition ?? null,
            }}
            image={
              <>
                {card.partOfSpeech && <span className="guest-pill">{card.partOfSpeech}</span>}
                {card.imageUrl && (
                  <Image
                    width={160}
                    height={96}
                    unoptimized
                    src={card.imageUrl}
                    alt=""
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                  />
                )}
              </>
            }
            backHeader={
              <span className="guest-pill" lang="en">
                {[card.word, card.partOfSpeech].filter(Boolean).join(' · ')}
              </span>
            }
          />
        </div>
        <Pronunciation key={card.vocabularyId} card={card} />
        <MemberAction
          member={member}
          href={'/study/vocabulary/' + encodeURIComponent(topic.topicId)}
          action="lưu từ vào mục yêu thích"
          className="guest-save guest-icon"
        >
          <Icon name={member ? 'book' : 'bookmark'} />
          <span className="sr-only">{member ? 'Mở chủ đề trong thư viện' : 'Lưu từ'}</span>
        </MemberAction>
        <span className="guest-flip" aria-hidden="true">
          <Icon name="flip" />
          {flipped ? 'Lật về mặt trước' : 'Chạm để lật thẻ'}
        </span>
      </div>
      <div className="guest-between guest-controls">
        <button
          type="button"
          className="landing-btn landing-outline"
          disabled={!position}
          onClick={() => step('previous')}
        >
          <Icon name="chevron" className="guest-left" />
          Thẻ trước
        </button>
        <button
          type="button"
          className="landing-btn"
          aria-haspopup={last ? 'dialog' : undefined}
          onClick={(event) => {
            if (event.detail < 2) step('next');
          }}
        >
          {last ? 'Hoàn tất' : 'Tiếp theo'}
          <Icon name={last ? 'check' : 'chevron'} />
        </button>
      </div>
      <p className="guest-hint">
        {last
          ? 'Chọn Hoàn tất để chuyển sang quiz 20 câu.'
          : 'Chạm vào thẻ để xem nghĩa hoặc chọn Tiếp theo để sang từ mới.'}
      </p>
      {finished && (
        <Confirmation
          title="Bạn đã học đủ 20 từ!"
          icon="trophy"
          label="Làm quiz 20 câu"
          cancel="Xem lại thẻ"
          onConfirm={openQuiz}
          onClose={() => step('review')}
        >
          Hãy thử nhớ lại nghĩa của 20 từ vừa học trong chủ đề <strong>{topic.topicName}</strong>.
        </Confirmation>
      )}
    </>
  );
}
