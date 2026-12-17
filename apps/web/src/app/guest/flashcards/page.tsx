import { notFound } from 'next/navigation';
import { GuestFlashcards } from '@/components/guest/flashcards';
import { TrialIntroduction } from '@/components/home/public-page';
import { trials } from '@/lib/integration/public-access';
import { studentRegistrationEnabled } from '@/lib/integration/registration-access';

export const metadata = { title: 'Học thử 20 từ' };

export default function Page() {
  if (process.env.NEXT_PUBLIC_DATA_MODE !== 'api') notFound();
  if (trials.flashcards.enabled)
    return <GuestFlashcards registrationEnabled={studentRegistrationEnabled()} />;
  return <TrialIntroduction kind="flashcards" registrationEnabled={studentRegistrationEnabled()} />;
}
