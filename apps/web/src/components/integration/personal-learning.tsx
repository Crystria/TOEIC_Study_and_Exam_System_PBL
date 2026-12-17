'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import {
  personalLearningApi,
  type PersonalTopic,
  type PersonalWord,
  type PersonalLesson,
} from '../../lib/integration/personal-learning';
import { failureMessage, GatewayError } from '../../lib/integration/client';
import { FlashcardPracticeSettings } from '../learning/flashcard-practice-settings';
import { PersonalWordComposer } from './personal-word-composer';
import { WordList, WordListRow } from './word-list';
import { GrammarPaper } from './grammar-content';
import { useFlashcardPracticeLimit } from '../learning/use-flashcard-practice-limit';
import { VocabularyEnglishDefinition } from '../learning/vocabulary-english-definition';
import { VocabularyFlashcard } from '../learning/vocabulary-flashcard';
import { VocabularyListCard } from '../learning/vocabulary-list-card';
import { TopicArt } from '../learning/vocabulary-topic-art';
import { Icon } from '../ui/icon';
import { ResourceState, useResource } from './shared';
import { SearchForm } from './search-form';
import { GrammarRow, GrammarTable } from '../learning/grammar-table';
import { ServerPagination } from './server-pagination';
import { flashcardTopicHref, VocabularySessionStart } from './vocabulary-session';
import { FavoriteVocabularyLibrary } from './vocabulary-saved';
import {
  PersonalContentEditor,
  PersonalDialog,
  type PersonalEditing,
} from './personal-learning-dialog';

type LibraryKind = 'vocabulary' | 'grammar';
type Removing =
  | { kind: 'topics'; item: PersonalTopic }
  | { kind: 'words'; item: PersonalWord }
  | { kind: 'lessons'; item: PersonalLesson };

export function LearningLibraryNav({
  kind,
  personal = false,
}: {
  kind: LibraryKind;
  personal?: boolean;
}) {
  const base = `/study/${kind}`;
  return (
    <nav className="personal-learning-tabs" aria-label="Thư viện học tập">
      <Link href={base} aria-current={!personal ? 'page' : undefined}>
        Thư viện chung
      </Link>
      <Link href={`${base}?library=personal`} aria-current={personal ? 'page' : undefined}>
        Của tôi
      </Link>
    </nav>
  );
}

export function PersonalLearningLibrary({ kind, ownerId }: { kind: LibraryKind; ownerId: string }) {
  const search = useSearchParams();
  const lessonId = kind === 'grammar' && search.get('lesson');
  if (lessonId) {
    const list = new URLSearchParams(search.toString());
    list.delete('lesson');
    return (
      <PersonalGrammarReader
        key={lessonId}
        id={lessonId}
        ownerId={ownerId}
        backHref={`/study/grammar?${list}`}
      />
    );
  }
  if (kind === 'vocabulary' && search.get('view') === 'favorites' && !search.get('topic')) {
    return (
      <section className="personal-learning-library">
        <h1>Từ vựng & Flashcard</h1>
        <LearningLibraryNav kind="vocabulary" personal />
        <PersonalVocabularyNav favorites />
        <FavoriteVocabularyLibrary />
      </section>
    );
  }

  return <PersonalLearningContent kind={kind} ownerId={ownerId} />;
}

function PersonalGrammarReader({
  id,
  ownerId,
  backHref,
}: {
  id: string;
  ownerId: string;
  backHref: string;
}) {
  const state = useResource(`personal-lesson:${ownerId}:${id}`, (signal) =>
    personalLearningApi.lessons.get(id, signal),
  );
  const [editing, setEditing] = useState(false);
  const lesson = state.data;
  function close(reload: boolean) {
    setEditing(false);
    if (reload) state.reload();
  }
  return (
    <section className="grammar-reader">
      <Link href={backHref}>← Bài học của tôi</Link>
      <ResourceState {...state} retry={state.reload} />
      {lesson && (
        <GrammarPaper title={lesson.title} content={lesson.content}>
          <button
            type="button"
            className="api-primary"
            aria-haspopup="dialog"
            onClick={() => setEditing(true)}
          >
            Sửa bài học
          </button>
        </GrammarPaper>
      )}
      {lesson && editing && (
        <PersonalContentEditor
          editing={{ kind: 'lessons', item: lesson }}
          ownerId={ownerId}
          onClose={close}
          onSaved={() => close(true)}
        />
      )}
    </section>
  );
}

function PersonalVocabularyNav({ favorites = false }: { favorites?: boolean }) {
  return (
    <nav className="personal-learning-tabs personal-vocabulary-nav" aria-label="Từ vựng của tôi">
      <Link
        href="/study/vocabulary?library=personal"
        aria-current={!favorites ? 'page' : undefined}
      >
        Danh sách của tôi
      </Link>
      <Link
        href="/study/vocabulary?library=personal&view=favorites"
        aria-current={favorites ? 'page' : undefined}
      >
        Yêu thích
      </Link>
    </nav>
  );
}

function PersonalLearningContent({ kind, ownerId }: { kind: LibraryKind; ownerId: string }) {
  const search = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const topicId = kind === 'vocabulary' ? search.get('topic') : null;
  const [limit, setLimit] = useFlashcardPracticeLimit(ownerId);
  const params = new URLSearchParams();
  for (const field of ['keyword', 'page', 'category']) {
    const value = search.get(field);
    if (value) params.set(field, value);
  }
  params.set('size', '12');
  if (topicId) params.set('topicId', topicId);
  const topics = useResource(`personal-topics:${params}`, (signal) =>
    kind === 'vocabulary' && !topicId
      ? personalLearningApi.topics.list(params, signal)
      : Promise.resolve(null),
  );
  const topic = useResource(`personal-topic:${topicId}`, (signal) =>
    topicId ? personalLearningApi.topics.get(topicId, signal) : Promise.resolve(null),
  );
  const words = useResource(`personal-words:${params}`, (signal) =>
    topicId ? personalLearningApi.words.list(params, signal) : Promise.resolve(null),
  );
  const lessons = useResource(`personal-lessons:${params}`, (signal) =>
    kind === 'grammar' ? personalLearningApi.lessons.list(params, signal) : Promise.resolve(null),
  );
  const [editing, setEditing] = useState<PersonalEditing | null>(null);
  const [savedTopic, setSavedTopic] = useState<PersonalTopic>();
  const [destination, setDestination] = useState<PersonalTopic>();
  const [removing, setRemoving] = useState<Removing | null>(null);
  const [mode, setMode] = useState<'list' | 'cards'>('list');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const state = kind === 'grammar' ? lessons : topicId ? words : topics;
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(search.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.set('library', 'personal');
    router.push(`${path}?${next}`);
  };
  const refresh = () => {
    if (kind === 'grammar') lessons.reload();
    else if (topicId) {
      words.reload();
      topic.reload();
    } else topics.reload();
  };
  const itemName =
    removing?.kind === 'topics'
      ? removing.item.name
      : removing?.kind === 'words'
        ? removing.item.word
        : removing?.item.title;
  const remove = async () => {
    if (!removing || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await personalLearningApi[removing.kind].remove(removing.item.id);
      setSavedTopic(undefined);
      setRemoving(null);
      setNotice('Đã xóa nội dung cá nhân.');
      refresh();
    } catch (cause) {
      if (cause instanceof GatewayError && cause.status === 404) {
        setRemoving(null);
        setNotice('Nội dung này không còn tồn tại. Danh sách đã được cập nhật.');
        refresh();
      } else setError(failureMessage(cause));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const pagination = state.data;
  const wordRows =
    topicId &&
    words.data?.items.map((item) => (
      <PersonalWord
        key={item.id}
        word={item}
        flashcard={mode === 'cards'}
        expanded={expanded === item.id}
        onToggle={() => setExpanded((id) => (id === item.id ? null : item.id))}
        onEdit={() =>
          setEditing({
            kind: 'words',
            item,
            topicId,
            topicName: topic.data?.name ?? 'Chủ đề hiện tại',
          })
        }
        onDelete={() => {
          setError('');
          setRemoving({ kind: 'words', item });
        }}
      />
    ));
  return (
    <section
      className={
        kind === 'grammar'
          ? 'personal-learning-library grammar-library'
          : 'personal-learning-library'
      }
    >
      <h1>{kind === 'vocabulary' ? 'Từ vựng & Flashcard' : 'Thư viện ngữ pháp'}</h1>
      <LearningLibraryNav kind={kind} personal />
      {kind === 'vocabulary' && <PersonalVocabularyNav />}
      <p className="personal-learning-intro">
        Tạo và lưu{' '}
        {kind === 'vocabulary'
          ? 'chủ đề, từ vựng và thẻ ghi nhớ'
          : 'bài học, ví dụ và ghi chú ngữ pháp'}{' '}
        riêng trong tài khoản của bạn.
      </p>
      {topicId && (
        <Link className="personal-learning-back" href="/study/vocabulary?library=personal">
          ← Danh sách từ vựng của tôi
        </Link>
      )}
      {topicId && <ResourceState {...topic} retry={topic.reload} />}

      {kind === 'vocabulary' && <FlashcardPracticeSettings limit={limit} onSave={setLimit} />}
      {topicId && topic.data && (
        <VocabularySessionStart topicId={topicId} scope="PERSONAL" limit={limit} />
      )}
      <div className="personal-learning-filters">
        <SearchForm
          key={search.get('keyword') ?? ''}
          total={pagination?.total}
          title={
            kind === 'grammar'
              ? 'Bài học của tôi'
              : topicId
                ? (topic.data?.name ?? 'Từ vựng của tôi')
                : 'Chủ đề của tôi'
          }
          unit={kind === 'grammar' ? 'bài' : topicId ? 'từ' : 'chủ đề'}
          placeholder={
            kind === 'grammar' ? 'Tìm bài học…' : topicId ? 'Tìm từ hoặc nghĩa…' : 'Tìm chủ đề…'
          }
          value={search.get('keyword') ?? ''}
          onSearch={(keyword) => update({ keyword, page: '1' })}
        >
          <button
            type="button"
            className="api-primary"
            title={kind === 'grammar' ? 'Thêm bài ngữ pháp' : undefined}
            aria-label={kind === 'grammar' ? 'Thêm bài ngữ pháp' : undefined}
            disabled={Boolean(topicId && !topic.data)}
            onClick={() => {
              if (topicId && topic.data) setDestination(topic.data);
              else setEditing(kind === 'grammar' ? { kind: 'lessons' } : { kind: 'topics' });
            }}
          >
            {kind === 'grammar' ? (
              <Icon name="plus" />
            ) : topicId ? (
              '+ Thêm từ vựng'
            ) : (
              '+ Thêm chủ đề'
            )}
          </button>
        </SearchForm>
      </div>
      {savedTopic && !topicId && kind === 'vocabulary' && (
        <div className="created-topic">
          <span role="status">
            Đã lưu chủ đề <strong>{savedTopic.name}</strong>.
          </span>
          <button type="button" className="api-primary" onClick={() => setDestination(savedTopic)}>
            Thêm từ vào chủ đề
          </button>
        </div>
      )}
      {notice && (
        <p role="status" className="personal-learning-notice">
          {notice}
        </p>
      )}
      <ResourceState {...state} retry={state.reload} empty={pagination?.total === 0} />
      {kind === 'vocabulary' && !topicId && (
        <div className="vocabulary-list-grid">
          {topics.data?.items.map((item, index) => (
            <VocabularyListCard
              key={item.id}
              art={<TopicArt className="vocabulary-topic-art" name={item.name} index={index} />}
              title={item.name}
              wordCount={item.wordCount}
              href={flashcardTopicHref(item.id, 'PERSONAL')}
              actionLabel="Mở danh sách"
              cornerActions={
                <>
                  <button
                    type="button"
                    onClick={() => setEditing({ kind: 'topics', item })}
                    aria-label={`Sửa chủ đề ${item.name}`}
                    title="Sửa chủ đề"
                  >
                    <Icon name="pencil" width="16" height="16" />
                  </button>
                  <button
                    type="button"
                    className="personal-learning-delete"
                    onClick={() => {
                      setError('');
                      setRemoving({ kind: 'topics', item });
                    }}
                    aria-label={`Xóa chủ đề ${item.name}`}
                    title="Xóa chủ đề"
                  >
                    <Icon name="trash" width="16" height="16" />
                  </button>
                </>
              }
            />
          ))}
        </div>
      )}
      {topicId && (
        <>
          <div className="personal-learning-view" role="group" aria-label="Cách hiển thị từ vựng">
            <button type="button" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
              Danh sách
            </button>
            <button type="button" aria-pressed={mode === 'cards'} onClick={() => setMode('cards')}>
              Flashcard
            </button>
          </div>
          {mode === 'cards' ? (
            <div className="vocabulary-flashcard-grid">{wordRows}</div>
          ) : (
            !!words.data?.items.length && <WordList personal>{wordRows}</WordList>
          )}
        </>
      )}
      {kind === 'grammar' && !!lessons.data?.items.length && (
        <GrammarTable label="Bài ngữ pháp của tôi">
          {lessons.data.items.map((item) => (
            <GrammarRow
              key={item.id}
              title={item.title}
              href={`${path}?${search}&lesson=${encodeURIComponent(item.id)}`}
              onEdit={() => setEditing({ kind: 'lessons', item })}
              onDelete={() => {
                setError('');
                setRemoving({ kind: 'lessons', item });
              }}
            >
              <p className="grammar-excerpt">
                {item.content.slice(0, 160).replace(/^#{1,6}\s+/gm, '')}
                {item.content.length > 160 && '…'}
              </p>
            </GrammarRow>
          ))}
        </GrammarTable>
      )}
      {pagination && <ServerPagination result={pagination} />}
      {destination && (
        <PersonalWordComposer
          ownerId={ownerId}
          topic={destination}
          onRefresh={refresh}
          onClose={(saved) => {
            setDestination(undefined);
            if (saved) {
              setSavedTopic(undefined);
              setNotice(`Đã thêm ${saved} từ vào chủ đề “${destination.name}”.`);
              if (!topicId) router.push(flashcardTopicHref(destination.id, 'PERSONAL'));
            }
          }}
        />
      )}
      {editing && (
        <PersonalContentEditor
          key={`${editing.kind}:${editing.item?.id ?? 'new'}`}
          editing={editing}
          ownerId={ownerId}
          onClose={(uncertain) => {
            setEditing(null);
            if (uncertain) {
              setNotice('Chưa xác nhận kết quả lưu. Mở lại form để thử lại cùng nội dung.');
              refresh();
            }
          }}
          onSaved={(saved) => {
            setEditing(null);
            setSavedTopic(saved);
            setNotice(saved ? '' : 'Đã lưu nội dung cá nhân.');
            if ((!saved || editing.item) && Number(search.get('page') ?? 1) > 1)
              update({ page: '1' });
            else refresh();
          }}
        />
      )}
      {removing && (
        <PersonalDialog title="Xóa nội dung cá nhân?" busy={busy} onClose={() => setRemoving(null)}>
          <p>Bạn muốn xóa “{itemName}”?</p>
          {removing.kind === 'topics' && (
            <p>
              Xóa chủ đề cũng xóa toàn bộ {removing.item.wordCount} từ vựng và Flashcard trong chủ
              đề này.
            </p>
          )}
          <p className="personal-learning-hint">Thao tác này không thể hoàn tác.</p>
          {error && (
            <p role="alert" className="api-error">
              {error}
            </p>
          )}
          <div className="personal-learning-dialog-actions">
            <button type="button" disabled={busy} onClick={() => setRemoving(null)}>
              Hủy
            </button>
            <button
              type="button"
              className="personal-learning-delete"
              disabled={busy}
              onClick={() => void remove()}
            >
              {busy ? 'Đang xóa…' : 'Xóa'}
            </button>
          </div>
        </PersonalDialog>
      )}
    </section>
  );
}

function PersonalWord({
  expanded,
  onToggle,
  word,
  flashcard,
  onEdit,
  onDelete,
}: {
  word: PersonalWord;
  flashcard: boolean;
  expanded: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const front = (
    <>
      <h2 lang="en">{word.word}</h2>
      {word.pronunciation && (
        <p className="personal-learning-pronunciation">{word.pronunciation}</p>
      )}
    </>
  );
  const definition = (
    <div className="personal-learning-definition">
      <p>{word.meaning}</p>
      <VocabularyEnglishDefinition definition={word.englishDefinition} />
      {word.example && <p className="personal-learning-example">{word.example}</p>}
    </div>
  );
  const actions = (
    <>
      <button type="button" onClick={onEdit} aria-label={`Sửa từ ${word.word}`} title="Sửa từ">
        <Icon name="pencil" width="16" height="16" />
      </button>
      <button
        type="button"
        className="personal-learning-delete"
        onClick={onDelete}
        aria-label={`Xóa từ ${word.word}`}
        title="Xóa từ"
      >
        <Icon name="trash" width="16" height="16" />
      </button>
    </>
  );
  if (flashcard)
    return (
      <VocabularyFlashcard
        className="personal-vocabulary-flashcard"
        word={word.word}
        front={front}
        back={definition}
        cornerActions={actions}
      />
    );

  return <WordListRow word={word} expanded={expanded} onToggle={onToggle} actions={actions} />;
}
