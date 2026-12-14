'use client';

import Image from 'next/image';
import { useState } from 'react';
import { LessonMarkdown } from '../learning/lesson-markdown';

type PassageAsset = {
  id: string;
  kind: string;
  content?: string | null;
  url?: string | null;
};

export function ExamImage({
  src,
  alt,
  className = 'reference-exam-image',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <p role="alert" lang="vi">
        Không tải được ảnh.{' '}
        <button type="button" onClick={() => setFailed(false)}>
          Thử tải lại
        </button>
      </p>
    );
  return (
    <Image
      className={className}
      src={src}
      alt={alt}
      width={680}
      height={380}
      unoptimized
      onError={() => setFailed(true)}
    />
  );
}

export function ExamPassage({
  groupId,
  passage,
  assets,
}: {
  groupId: string;
  passage?: string | null;
  assets: readonly PassageAsset[];
}) {
  return (
    <>
      {passage && <LessonMarkdown content={passage} idPrefix={`passage-${groupId}-`} />}
      {assets.map((asset) =>
        asset.kind === 'AUDIO' ? null : (
          <div key={asset.id}>
            {asset.content && (
              <LessonMarkdown content={asset.content} idPrefix={`asset-${asset.id}-`} />
            )}
            {asset.kind === 'IMAGE' && asset.url && (
              <ExamImage key={asset.url} src={asset.url} alt="Tài liệu nhóm câu hỏi" />
            )}
          </div>
        ),
      )}
    </>
  );
}
