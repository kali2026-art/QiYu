import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const baseProps: IconProps = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true
}

export function QiyuLogoIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3c4.97 0 9 3.69 9 8.25 0 4.56-4.03 8.25-9 8.25-1.45 0-2.82-.31-4.04-.87L4 20l1.16-3.32A7.78 7.78 0 0 1 3 11.25C3 6.69 7.03 3 12 3Z" />
      <path d="M9.5 10.75c.8-.9 2-.9 2.75 0 .75.9 1.95.9 2.75 0" />
      <circle cx="12" cy="14.25" r="0.85" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function PlusIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function SidebarToggleIcon({
  collapsed,
  ...props
}: IconProps & { collapsed?: boolean }): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
      {collapsed ? <path d="m13 10 2.5 2-2.5 2" /> : <path d="m15 10-2.5 2 2.5 2" />}
    </svg>
  )
}

export function GraphNodesIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="18" cy="7" r="2.5" />
      <circle cx="12" cy="18" r="2.5" />
      <path d="M8.3 6.8 15.6 6.9M7.3 8.2l3.5 7.5M16.7 9.2l-3.4 6.5" />
    </svg>
  )
}

export function BookDiaryIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v18H7.5A2.5 2.5 0 0 0 5 22V4.5Z" />
      <path d="M5 19.5A2.5 2.5 0 0 1 7.5 17H19" />
      <path d="M9 7h6M9 11h4" />
    </svg>
  )
}

export function SlidersSettingsIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  )
}

export function MoreHorizontalIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function BrainMemoryIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 3.5 14.2 9l5.3 2.2-5.3 2.2L12 18.7l-2.2-5.3-5.3-2.2L9.8 9 12 3.5Z" />
      <path d="M18.5 17.5 19.3 19.5 21.3 20.3 19.3 21.1 18.5 23.1 17.7 21.1 15.7 20.3 17.7 19.5Z" />
    </svg>
  )
}

export function PaletteWallpaperIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m21 15-4.5-4.5L7 20" />
    </svg>
  )
}

export function ImagePlusIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="3" y="4" width="16" height="16" rx="3" />
      <circle cx="8.5" cy="9.5" r="1.4" />
      <path d="m19 14.5-3.8-3.8L7 19" />
      <path d="M19 2v5M16.5 4.5h5" />
    </svg>
  )
}

export function SmileStickerIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 14.5s1.3 1.8 3.5 1.8 3.5-1.8 3.5-1.8" />
      <circle cx="9" cy="9.8" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="9.8" r="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function SendArrowIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  )
}

export function StopSquareIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function CopyIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2.2" />
      <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" />
    </svg>
  )
}

export function RefreshIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M20 11a8 8 0 0 0-14.5-4.7L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.7L20 16" />
      <path d="M20 20v-4h-4" />
    </svg>
  )
}

export function BookmarkPlusIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M6 4h12a1 1 0 0 1 1 1v16l-7-4-7 4V5a1 1 0 0 1 1-1Z" />
      <path d="M12 8v5M9.5 10.5h5" />
    </svg>
  )
}

export function EditPenIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M16.5 3.8a2.1 2.1 0 0 1 3 3L8 18.3 4 19.5l1.2-4L16.5 3.8Z" />
    </svg>
  )
}

export function CloseIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  )
}

export function ArrowDownIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} {...props}>
      <path d="M12 5v14M6 13l6 6 6-6" />
    </svg>
  )
}

export function WindowMinimizeIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} strokeWidth={1.65} {...props}>
      <path d="M6.5 12h11" />
    </svg>
  )
}

export function WindowMaximizeIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} strokeWidth={1.65} {...props}>
      <rect x="5.75" y="5.75" width="12.5" height="12.5" rx="3.2" />
    </svg>
  )
}

export function WindowRestoreIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} strokeWidth={1.6} {...props}>
      <rect x="5.5" y="8.5" width="10" height="10" rx="2.6" />
      <path d="M8.75 8.5V7.3A1.8 1.8 0 0 1 10.55 5.5h6.15a1.8 1.8 0 0 1 1.8 1.8v6.15a1.8 1.8 0 0 1-1.8 1.8H15.5" />
    </svg>
  )
}

export function WindowCloseIcon(props: IconProps): JSX.Element {
  return (
    <svg {...baseProps} strokeWidth={1.65} {...props}>
      <path d="M7.25 7.25l9.5 9.5M16.75 7.25l-9.5 9.5" />
    </svg>
  )
}
