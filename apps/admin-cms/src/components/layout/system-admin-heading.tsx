import Link from 'next/link';
import { Icon, type IconName } from '../../../../web/src/components/ui/icon';

const sectionIcons = {
  users: 'user',
  audit: 'clock',
  account: 'lock',
} satisfies Record<string, IconName>;

export function SystemAdminHeading({
  title,
  description,
  section,
  id,
  back,
}: {
  title: string;
  description: string;
  section: keyof typeof sectionIcons;
  id?: string;
  back?: { href: string; label: string };
}) {
  return (
    <>
      {back && (
        <Link className="sys-back-link" href={back.href}>
          <Icon name="arrow" />
          {back.label}
        </Link>
      )}
      <header className="sys-page-heading">
        <div>
          <h1 id={id}>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="sys-page-heading-icon">
          <Icon name={sectionIcons[section]} />
        </span>
      </header>
    </>
  );
}
