import type { ReactElement, SVGProps } from 'react'

type IconProps = { size?: number; className?: string }

function base(props: IconProps, defaultSize = 16): SVGProps<SVGSVGElement> {
  return {
    width: props.size ?? defaultSize, height: props.size ?? defaultSize, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': true, className: props.className,
  }
}

/** Original Neuralwatt-inspired pulse mark: an open energy ring around a bolt. */
export function NeuralwattMark({ size = 16, className }: IconProps): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <path d="M20.2 9.2A9 9 0 1 0 21 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.9 6.4 8.3 12.7h3.1l-.7 4.9 4.9-6.9h-3.2l.5-4.3Z" fill="currentColor" />
    </svg>
  )
}

export function IconRefresh(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5" /><path d="M4 4v4.5h4.5" /><path d="M4 13a8 8 0 0 0 14.3 4.3L20 15.5" /><path d="M20 20v-4.5h-4.5" /></svg>
}
export function IconPlus(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M12 5v14M5 12h14" /></svg>
}
export function IconTrash(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M4 7h16M9 7V4.5h6V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5" /></svg>
}
export function IconClose(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M6 6l12 12M18 6 6 18" /></svg>
}
export function IconCheck(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
}
export function IconChevronRight(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="m9 5 7 7-7 7" /></svg>
}
export function IconChevronDown(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="m5 9 7 7 7-7" /></svg>
}
export function IconSearch(props: IconProps): ReactElement {
  return <svg {...base(props)}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
}
export function IconAlert(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M12 3.5 2.8 19.5h18.4L12 3.5Z" /><path d="M12 10v4.2M12 17.1v.1" /></svg>
}
export function IconInfo(props: IconProps): ReactElement {
  return <svg {...base(props)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 7.8v.1" /></svg>
}
export function IconBars(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>
}
export function IconTrendUp(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="m3 17 6-6 4 4 8-8" /><path d="M15 7h6v6" /></svg>
}
export function IconSliders(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M4 7h10M18 7h2M4 17h2M10 17h10" /><circle cx="16" cy="7" r="2" /><circle cx="8" cy="17" r="2" /></svg>
}
export function IconSpark(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M5.6 5.6l2.5 2.5M15.9 15.9l2.5 2.5M18.4 5.6l-2.5 2.5M8.1 15.9l-2.5 2.5" /><circle cx="12" cy="12" r="3" /></svg>
}
export function IconKey(props: IconProps): ReactElement {
  return <svg {...base(props)}><circle cx="8" cy="15" r="4" /><path d="m11 12 8.5-8.5M16 7l2.5 2.5M18.5 4.5 21 7" /></svg>
}
export function IconChat(props: IconProps): ReactElement {
  return <svg {...base(props)}><path d="M4 5.5h16v11H9l-5 3.5v-14.5Z" /></svg>
}
export function IconDashboard(props: IconProps): ReactElement {
  return <svg {...base(props)}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></svg>
}
export function IconClock(props: IconProps): ReactElement {
  return <svg {...base(props)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5.2l3.4 2" /></svg>
}
