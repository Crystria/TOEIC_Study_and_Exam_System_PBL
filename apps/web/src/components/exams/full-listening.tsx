'use client';
import { useEffect, useRef, useState } from 'react';

type State = 'starting' | 'playing' | 'blocked' | 'error' | 'ended';

export function FullListening({
  attemptId,
  source,
  locked,
}: {
  attemptId: string;
  source: string;
  locked: boolean;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const storageKey = 'toeic:full-listening:' + attemptId;
  const [state, setState] = useState<State>('starting');
  const [volume, setVolume] = useState(1);
  const position = useRef(0);
  function persist(value: number | string) {
    try {
      localStorage.setItem(storageKey, String(value));
    } catch {
      /* Playback works without browser storage. */
    }
  }
  useEffect(() => {
    const player = audio.current!;
    if (locked) {
      player.pause();
      return;
    }
    let active = true;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === 'ended') {
        setState('ended');
        return;
      }
      if (Number.isFinite(Number(saved)) && Number(saved) > 0) position.current = Number(saved);
    } catch {
      /* Storage is optional. */
    }
    player.src = source;
    player.currentTime = position.current;
    void player.play().catch((error) => {
      if (active) setState(error.name === 'NotAllowedError' ? 'blocked' : 'error');
    });
    return () => {
      active = false;
      player.pause();
    };
  }, [source, storageKey, locked]);
  function resume() {
    const player = audio.current!;
    if (locked || state === 'ended') return;
    if (player.error) {
      player.load();
      player.currentTime = position.current;
    }
    setState('starting');
    void player.play().catch(() => setState('error'));
  }
  return (
    <div className="reference-exam-audio exam-full-listening">
      <audio
        ref={audio}
        preload="auto"
        onPlaying={() => setState('playing')}
        onError={() => setState('error')}
        onPause={(e) => {
          if (!e.currentTarget.ended && !locked)
            setState((old) => (old === 'playing' ? 'blocked' : old));
        }}
        onTimeUpdate={(e) => {
          const player = e.currentTarget;
          if (player.ended || player.currentTime <= position.current) return;
          const time = player.currentTime;
          if (Math.floor(time) !== Math.floor(position.current)) persist(time);
          position.current = time;
        }}
        onEnded={() => {
          persist('ended');
          setState('ended');
        }}
      />
      <span role="status">
        {locked
          ? 'Đã hết giờ'
          : state === 'ended'
            ? 'Đã phát hết phần nghe'
            : state === 'playing'
              ? 'Đang phát Listening · Part 1–4'
              : state === 'error'
                ? 'Không tải được audio'
                : state === 'blocked'
                  ? 'Audio toàn đề'
                  : 'Đang tải audio…'}
      </span>
      {!locked && (state === 'blocked' || state === 'error') && (
        <button type="button" onClick={resume}>
          {state === 'error' ? 'Thử lại' : position.current ? 'Tiếp tục nghe' : 'Bắt đầu nghe'}
        </button>
      )}
      {!locked && state !== 'ended' && (
        <label>
          Âm lượng{' '}
          <input
            type="range"
            min="0"
            max="1"
            step=".05"
            value={volume}
            onChange={(e) => {
              audio.current!.volume = Number(e.target.value);
              setVolume(Number(e.target.value));
            }}
          />
        </label>
      )}
    </div>
  );
}
