import React from 'react';

export function BrandChevronMark({ className = 'rl-brand-mark' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 36" fill="none" aria-hidden="true">
      <polygon points="8,34 21,2 37,2 24,34" fill="#DAFE32" />
      <polygon points="29,34 42,2 56,2 49,18 39,18 33,34" fill="#DAFE32" />
      <polygon points="41,24 55,24 51,34 37,34" fill="#FFFFFF" />
    </svg>
  );
}

export function CountryFlag({
  country,
  className = 'rl-flag',
}: {
  country: 'italy' | 'switzerland' | 'japan';
  className?: string;
}) {
  if (country === 'italy') {
    return (
      <svg className={className} viewBox="0 0 33 22" aria-hidden="true">
        <rect width="11" height="22" x="0" y="0" fill="#009246" />
        <rect width="11" height="22" x="11" y="0" fill="#F1F2F1" />
        <rect width="11" height="22" x="22" y="0" fill="#CE2B37" />
      </svg>
    );
  }
  if (country === 'switzerland') {
    return (
      <svg className={className} viewBox="0 0 33 22" aria-hidden="true">
        <rect width="33" height="22" fill="#D52B1E" />
        <rect x="14" y="4.5" width="5" height="13" fill="#FFFFFF" />
        <rect x="10" y="8.5" width="13" height="5" fill="#FFFFFF" />
      </svg>
    );
  }
  return (
    <svg className={className} viewBox="0 0 33 22" aria-hidden="true">
      <rect width="33" height="22" fill="#F6F7F9" />
      <circle cx="16.5" cy="11" r="6.2" fill="#BC002D" />
    </svg>
  );
}

export function CreditCoinIcon({ className = 'rl-cr-coin' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="#FFDA58" stroke="#B68812" strokeWidth="2" />
      <circle cx="16" cy="16" r="10.2" stroke="#9D720A" strokeWidth="1.4" />
      <path
        d="M19.5 12.6C18.8 11.6 17.6 11 16.2 11C13.7 11 11.8 13.1 11.8 16C11.8 18.9 13.7 21 16.2 21C17.7 21 18.9 20.3 19.6 19.2"
        stroke="#090D10"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function TrophyIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 4H17V9.5C17 12.5 14.8 14.8 12 14.8C9.2 14.8 7 12.5 7 9.5V4Z"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M7 6H4V8.5C4 10.4 5.3 11.8 7.2 12M17 6H20V8.5C20 10.4 18.7 11.8 16.8 12"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M12 15V19M8.5 20H15.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function GarageIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 10L12 4L21 10V20H17V13H7V20H3V10Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M9 16.5H15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function FlagCheckeredIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 3V21" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M5 4.5H19L17 9.5L19 14.5H5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M10 4.5V14.5M14.5 4.5V14.5M5 9.5H17" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function SettingsGearIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.4" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 2.8V5.2M12 18.8V21.2M21.2 12H18.8M5.2 12H2.8M18.5 5.5L16.8 7.2M7.2 16.8L5.5 18.5M18.5 18.5L16.8 16.8M7.2 7.2L5.5 5.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DoubleChevronIcon({ className = 'dbl-arrow' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 30 26" fill="none" aria-hidden="true">
      <path
        d="M4 4L14 13L4 22M15 4L25 13L15 22"
        stroke="currentColor"
        strokeWidth="3.6"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function WrenchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14.7 6.3A4.5 4.5 0 0 0 8.9 11.9L4 16.8L7.2 20L12.1 15.1A4.5 4.5 0 0 0 17.7 9.3L15.1 11.9L12.1 8.9L14.7 6.3Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EyeCarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M2.5 12C4.8 7.5 8.2 5.5 12 5.5C15.8 5.5 19.2 7.5 21.5 12C19.2 16.5 15.8 18.5 12 18.5C8.2 18.5 4.8 16.5 2.5 12Z"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <polygon
        points="12,2.5 14.9,8.5 21.5,9.4 16.7,14 17.9,20.5 12,17.4 6.1,20.5 7.3,14 2.5,9.4 9.1,8.5"
        fill={filled ? '#DAFE32' : 'rgba(255,255,255,0.22)'}
      />
    </svg>
  );
}

export function StatMetricIcon({ kind }: { kind: 'speed' | 'accel' | 'handling' | 'nitro' }) {
  if (kind === 'speed') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4.5 17.5A8.5 8.5 0 1 1 19.5 17.5"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path d="M12 13L16.8 8.2" stroke="#DAFE32" strokeWidth="2.3" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'accel') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 17L10 11L13.5 14.5L20 7M20 7H14.5M20 7V12.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === 'handling') {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2.1" />
        <circle cx="12" cy="12" r="2.2" stroke="currentColor" strokeWidth="2" />
        <path d="M4 12H9.8M14.2 12H20M12 14.2V20" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <polygon
        points="13.5,2.5 5.5,13.5 11.8,13.5 10.5,21.5 18.5,10.5 12.2,10.5"
        fill="currentColor"
      />
    </svg>
  );
}

export function StopwatchIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="13.5" r="7.8" stroke="currentColor" strokeWidth="2.1" />
      <path
        d="M9.5 2.8H14.5M12 2.8V5.5M17.5 7.5L19.3 5.7M12 13.5L15.4 10.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function RouteDistanceIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="6.5" cy="18" r="2.5" stroke="currentColor" strokeWidth="2" />
      <circle cx="17.5" cy="6" r="2.5" stroke="currentColor" strokeWidth="2" />
      <path
        d="M9 18H13.5C15.4 18 16.5 16.8 16.5 15C16.5 13.2 15.4 12 13.5 12H10.5C8.6 12 7.5 10.8 7.5 9C7.5 7.2 8.6 6 10.5 6H15"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  );
}

export function PauseBarsIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="6" y="4" width="4" height="16" fill="currentColor" />
      <rect x="14" y="4" width="4" height="16" fill="currentColor" />
    </svg>
  );
}

export function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.5 12.5L9.5 17.5L19.5 6.5"
        stroke="currentColor"
        strokeWidth="3.2"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function BackArrowIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15 5L8 12L15 19M8 12H20"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="square"
      />
    </svg>
  );
}

export function RetryIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4.5 10A7.8 7.8 0 1 1 6.2 17.2M4.5 4.8V10.2H9.9"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
