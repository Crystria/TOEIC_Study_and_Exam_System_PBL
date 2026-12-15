import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = { title: 'Chi tiết từ vựng' };

export default function VocabularyWordPage({ params }: { params: { topicId: string } }) {
  if (process.env.NEXT_PUBLIC_DATA_MODE !== 'api') {
    redirect(`/study/vocabulary/${encodeURIComponent(params.topicId)}`);
  }
  return null;
}
