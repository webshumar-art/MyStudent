interface BrandMarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandMark({ size = 'md', className = '' }: BrandMarkProps) {
  const sizeClass =
    size === 'xs'
      ? 'w-6 h-6 rounded-lg'
      : size === 'sm'
      ? 'w-8 h-8 rounded-xl'
      : size === 'lg'
      ? 'w-11 h-11 rounded-2xl'
      : 'w-9 h-9 rounded-xl';

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex items-center justify-center shrink-0 liquid-btn-primary shadow-xs overflow-hidden ${sizeClass} ${className}`}
    >
      <svg
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[62%] h-[62%] text-white"
      >
        <path
          d="M4.5 7.5C4.5 6.39543 5.39543 5.5 6.5 5.5H11.2C12.7464 5.5 14 6.7536 14 8.3V22.5C14 21.1193 12.8807 20 11.5 20H6.5C5.39543 20 4.5 19.1046 4.5 18V7.5Z"
          fill="currentColor"
          fillOpacity="0.92"
        />
        <path
          d="M23.5 7.5C23.5 6.39543 22.6046 5.5 21.5 5.5H16.8C15.2536 5.5 14 6.7536 14 8.3V22.5C14 21.1193 15.1193 20 16.5 20H21.5C22.6046 20 23.5 19.1046 23.5 18V7.5Z"
          fill="currentColor"
          fillOpacity="0.65"
        />
        <path
          d="M14 3.5L15.05 5.95L17.5 7L15.05 8.05L14 10.5L12.95 8.05L10.5 7L12.95 5.95L14 3.5Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}
