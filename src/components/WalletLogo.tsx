'use client';

interface WalletLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export function WalletLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: WalletLogoProps) {
  const boxSizes = {
    sm: 'w-8 h-8 rounded-xl',
    md: 'w-9 h-9 rounded-xl',
    lg: 'w-12 h-12 rounded-2xl',
  };
  const svgSizes = {
    sm: 18,
    md: 20,
    lg: 28,
  };
  const textSizes = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-xl',
  };

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div
        className={`${boxSizes[size]} flex items-center justify-center shrink-0 shadow-sm`}
        style={{
          background: 'linear-gradient(135deg, #3186ff 0%, #1d4ed8 100%)',
        }}
        aria-hidden="true"
      >
        <svg
          width={svgSizes[size]}
          height={svgSizes[size]}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1S6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714s4.522 6.197 9.714 9.715"
            fill="#FFFFFF"
          />
        </svg>
      </div>
      {showWordmark && (
        <span className={`${textSizes[size]} font-bold tracking-tight text-[var(--mw-text)]`}>
          My Wallet
        </span>
      )}
    </div>
  );
}
