import { notFound } from 'next/navigation';
import { GuestPart } from '@/components/guest/part';
import { TrialIntroduction } from '@/components/home/public-page';
import { trials } from '@/lib/integration/public-access';
import { studentRegistrationEnabled } from '@/lib/integration/registration-access';

export const metadata = { title: 'Thi thử một Part' };

export default function Page() {
  if (process.env.NEXT_PUBLIC_DATA_MODE !== 'api') notFound();
  if (trials.part.enabled) return <GuestPart registrationEnabled={studentRegistrationEnabled()} />;
  return <TrialIntroduction kind="part" registrationEnabled={studentRegistrationEnabled()} />;
}
