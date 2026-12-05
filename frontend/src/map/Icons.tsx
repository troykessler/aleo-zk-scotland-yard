import type { Mode } from './network'

type IconName = Mode | 'search' | 'fit' | 'plus' | 'minus' | 'layers' | 'pin' | 'cursor' | 'lock' | 'check'

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const shapes = {
    lock: <><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></>,
    check: <path d="m4 12 5 5L20 6"/>,
    Taxi: <><path d="m3 13 2-5h11l3 5 2 1v4H2v-4zM7 8l2-3h4l2 3M5 13h13" /><circle cx="6" cy="18" r="1.5"/><circle cx="17" cy="18" r="1.5"/></>,
    Bus: <><rect x="4" y="3" width="16" height="16" rx="3"/><path d="M4 10h16M8 5v5m4-5v5m4-5v5M7 19v2m10-2v2M7 15h2m6 0h2"/></>,
    Underground: <><circle cx="12" cy="12" r="8"/><path d="M2 10h20v4H2z" fill="var(--icon-bg, white)"/></>,
    Ferry: <><path d="m2 14 10-3 10 3-4 5H6zM7 12V7h10v5m-7-5V4h4v3M2 21q2-2 5 0 2-2 5 0 2-2 5 0 2-2 5 0"/></>,
    search: <><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/></>,
    fit: <><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/><circle cx="12" cy="12" r="2"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    minus: <path d="M5 12h14"/>,
    layers: <><path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/></>,
    pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.4"/></>,
    cursor: <path d="m5 3 14 11-7 1-3 6z"/>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>
}
