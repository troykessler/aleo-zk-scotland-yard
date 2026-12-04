import { modes } from './network'

const [taxi, bus, underground, ferry] = modes

/** The crown, number plate and lower tab remain visible at every zoom level. */
export function StationBadge({ id, services }: { id: number; services: number }) {
  const plateWidth = id >= 100 ? 19 : 17
  return <g stroke="#172820" strokeWidth="1.45" strokeLinejoin="round">
    <path d="M-6.8,-3.3 a6.8,8.4 0 0 1 13.6,0Z" fill={services & bus.bit ? bus.color : taxi.color}/>
    <path d="M-6.8,3.3 a6.8,8.4 0 0 0 13.6,0Z" fill={services & ferry.bit ? ferry.color : taxi.color}/>
    {Boolean(services & ferry.bit) && <path d="M-4 8q1-1 2 0t2 0t2 0t2 0" fill="none" stroke="#fff" strokeWidth="1.15"/>}
    <rect x={-plateWidth / 2} y="-5.4" width={plateWidth} height="10.8" rx="1.8"
      fill={services & underground.bit ? underground.color : taxi.color}/>
    <text stroke="none" fill="#141d1b" textAnchor="middle" dy="3.3" fontSize="9.5"
      fontFamily="Arial, sans-serif" fontWeight="800">{id}</text>
  </g>
}
