import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createPartSession,
  draftClosed,
  expiredPart,
  partError,
  toggleChoice,
  type GuestExam,
  type GuestExamResult,
  type PartOption,
  type Selections,
} from '../../lib/integration/guest-part-taking';

type DraftState = 'empty' | 'pending' | 'saved' | 'failed';
type Submission = { state: 'taking' | 'sending' } | { state: 'failed'; message: string };

export function usePartSession(
  exam: GuestExam,
  onResult: (result: GuestExamResult) => void,
  onExpire: () => void,
) {
  const [session] = useState(() => createPartSession(exam));
  const [seconds, setSeconds] = useState(session.remaining);
  const [choices, setChoices] = useState<Selections>(new Map());
  const [draft, setDraft] = useState<DraftState>('empty');
  const [draftError, setDraftError] = useState('');
  const [submission, setSubmission] = useState<Submission>({ state: 'taking' });
  const sending = useRef(false);
  const alive = useRef(false);
  const timedOut = seconds === 0;
  const locked = timedOut || submission.state !== 'taking';

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (timedOut) return;
    const tick = () => setSeconds((previous) => Math.min(previous, session.remaining()));
    const timer = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [session, timedOut]);

  useEffect(() => {
    if (locked || draft !== 'pending') return;
    let active = true;
    const timer = window.setTimeout(async () => {
      if (!session.remaining() || sending.current) return;
      try {
        await session.draft(choices);
        if (active) setDraft('saved');
      } catch (error) {
        if (!active || sending.current) return;
        if (expiredPart(error)) return onExpire();
        if (draftClosed(error)) return setSeconds(0);
        setDraftError(partError(error));
        setDraft('failed');
      }
    }, 700);
    return () => {
      // An earlier response must never acknowledge or replace newer choices.
      active = false;
      window.clearTimeout(timer);
    };
  }, [choices, draft, locked, session, onExpire]);

  const submit = useCallback(async () => {
    if (sending.current) return;
    sending.current = true;
    setSubmission({ state: 'sending' });
    try {
      const result = await session.submit(choices);
      if (alive.current) onResult(result);
    } catch (error) {
      if (!alive.current) return;
      if (expiredPart(error)) return onExpire();
      sending.current = false;
      setSubmission({ state: 'failed', message: partError(error) });
    }
  }, [choices, session, onResult, onExpire]);

  useEffect(() => {
    if (timedOut && submission.state === 'taking') void submit();
  }, [timedOut, submission.state, submit]);

  function select(id: string, code: PartOption) {
    if (locked || sending.current || !session.remaining()) return;
    setChoices((previous) => toggleChoice(previous, id, code));
    setDraft('pending');
  }

  return {
    seconds,
    locked,
    choices,
    select,
    submission,
    submit,
    draft,
    draftError,
    retryDraft: () => setDraft('pending'),
  };
}
