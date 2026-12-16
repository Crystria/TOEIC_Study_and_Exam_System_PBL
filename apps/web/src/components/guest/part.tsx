'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GuestExam, GuestPartResult, GuestTest } from '../../lib/integration/guest-part';
import { PublicPage } from '../home/public-page';
import { useSession } from '../integration/shared';
import { PartLibrary, PartSetup, type LibrarySearch } from './part-library';
import { PartResult } from './part-result';
import { GuestPartTaking } from './part-taking';
import '@/styles/guest-part.css';

type Screen =
  | { name: 'library'; search: LibrarySearch }
  | { name: 'setup'; test: GuestTest; search: LibrarySearch }
  | { name: 'taking'; title: string; exam: GuestExam }
  | { name: 'result'; title: string; part: number; result: GuestPartResult }
  | { name: 'expired' };

const library = (): Screen => ({ name: 'library', search: { keyword: '', page: 1 } });

export function GuestPart({ registrationEnabled }: { registrationEnabled: boolean }) {
  const member = Boolean(useSession().data);
  const [screen, setScreen] = useState(library);
  const content = useRef<HTMLElement>(null);
  // A stale response must not re-open a discarded attempt or replace another result.
  const advance = useCallback(
    (next: Screen) => {
      setScreen((current) => (current === screen ? next : current));
    },
    [screen],
  );
  const expire = useCallback(() => advance({ name: 'expired' }), [advance]);
  const showResult = useCallback(
    (result: GuestPartResult) => {
      if (screen.name === 'taking')
        advance({ name: 'result', part: screen.exam.part, title: screen.title, result });
    },
    [advance, screen],
  );

  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) setScreen(library());
    }
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  }, []);

  useEffect(() => {
    if (screen.name === 'taking') return;
    content.current?.querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [screen.name]);

  return (
    <PublicPage
      member={member}
      registrationEnabled={registrationEnabled}
      inProgress={screen.name === 'taking'}
    >
      {screen.name === 'taking' ? (
        <GuestPartTaking
          key={screen.exam.sessionId}
          exam={screen.exam}
          title={screen.title}
          onResult={showResult}
          onExpire={expire}
        />
      ) : (
        <section className="landing-wrap guest-part" data-screen={screen.name} ref={content}>
          {screen.name === 'library' && (
            <PartLibrary
              member={member}
              initial={screen.search}
              onSelect={(test, search) => advance({ name: 'setup', test, search })}
            />
          )}
          {screen.name === 'setup' && (
            <PartSetup
              member={member}
              test={screen.test}
              onBack={() => advance({ name: 'library', search: screen.search })}
              onStart={(exam) => advance({ name: 'taking', exam, title: screen.test.title })}
            />
          )}
          {(screen.name === 'result' || screen.name === 'expired') && (
            <PartResult
              member={member}
              outcome={screen.name === 'result' ? screen : undefined}
              onRestart={() => advance(library())}
            />
          )}
        </section>
      )}
    </PublicPage>
  );
}
