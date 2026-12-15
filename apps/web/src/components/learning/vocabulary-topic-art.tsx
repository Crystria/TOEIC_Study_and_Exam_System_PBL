import { Icon } from '../ui/icon';

const symbols = ['book', 'target', 'pencil', 'headphones', 'clipboard', 'sparkles'] as const;

export function TopicArt({
  name,
  index,
  className,
}: {
  name: string;
  index: number;
  className: string;
}) {
  const icon = /office|văn phòng/i.test(name) ? 'briefcase' : symbols[index % symbols.length];
  return (
    <span className={className} aria-hidden="true">
      <svg viewBox="0 0 190 124">
        <circle cx="24" cy="28" r="5" fill="currentColor" opacity=".45" />
        <path d="M163 33q0 9 9 10-9 0-9 10 0-10-9-10 9-1 9-10" fill="currentColor" />
        <rect
          x="47"
          y="18"
          width="103"
          height="78"
          rx="11"
          transform="rotate(10 99 57)"
          fill="currentColor"
          opacity=".4"
        />
        <rect x="40" y="29" width="108" height="77" rx="10" fill="currentColor" />
        <path d="M47 96h94" stroke="#000" strokeWidth="3" opacity=".1" />
        <Icon name={icon} x="71" y="42" width="46" height="46" color="white" />
      </svg>
    </span>
  );
}
