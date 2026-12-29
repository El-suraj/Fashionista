// Original line icons (24px grid, 1.8 stroke). Decorative by default — the
// button around each icon carries the accessible label.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 24, rest: SVGProps<SVGSVGElement>) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...rest,
});

export const HeartIcon = ({ size, filled, ...r }: P & { filled?: boolean }) => (
  <svg {...base(size, r)} fill={filled ? "currentColor" : "none"}>
    <path d="M12 20.3S3.5 15.4 3.5 9.2A4.4 4.4 0 0 1 12 7.1a4.4 4.4 0 0 1 8.5 2.1c0 6.2-8.5 11.1-8.5 11.1Z" />
  </svg>
);
export const ShareIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z" />
  </svg>
);
/** Speech bubble with a needle — "Suggest a change". */
export const SuggestIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.1-4.4A8.5 8.5 0 1 1 20.5 12Z" />
    <path d="M9 12h6M12 9v6" />
  </svg>
);
export const FlagIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M5 21V4m0 0h11l-2 4 2 4H5" />
  </svg>
);
export const MoreIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <circle cx="5" cy="12" r="1" fill="currentColor" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
    <circle cx="19" cy="12" r="1" fill="currentColor" />
  </svg>
);
export const HelpIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7" />
    <path d="M12 17h.01" strokeWidth={2.6} />
  </svg>
);
export const HomeIcon = ({ size, filled, ...r }: P & { filled?: boolean }) => (
  <svg {...base(size, r)} fill={filled ? "currentColor" : "none"}>
    <path d="M3.5 10.5 12 3.5l8.5 7V20a.5.5 0 0 1-.5.5h-5v-6h-6v6H4a.5.5 0 0 1-.5-.5v-9.5Z" />
  </svg>
);
export const SearchIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20.5 20.5-4.5-4.5" />
  </svg>
);
export const UserIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </svg>
);
export const PinIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21Z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </svg>
);
export const CloseIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const CheckIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const CopyIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
  </svg>
);
export const ChevronLeftIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="m15 5-7 7 7 7" />
  </svg>
);
export const ChatIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M4 5h16v11H8l-4 4V5Z" />
  </svg>
);
export const PhoneIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5L16 14l4 1.5V19a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z" />
  </svg>
);
export const CameraIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
  </svg>
);
/** Circular arrow: refresh. */
export const RefreshIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M20 12a8 8 0 1 1-2.34-5.66" />
    <path d="M20 4v5h-5" />
  </svg>
);
/** Solid play triangle, slightly right of centre so it looks centred in a circle. */
export const PlayIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)} fill="currentColor" stroke="none">
    <path d="M8.5 5.6v12.8a.9.9 0 0 0 1.37.77l10.1-6.4a.9.9 0 0 0 0-1.54L9.87 4.83A.9.9 0 0 0 8.5 5.6Z" />
  </svg>
);
/** Film strip: "add a video". */
export const VideoIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <rect x="3" y="6" width="13" height="12" rx="3" />
    <path d="m16 10.5 5-3v9l-5-3" />
  </svg>
);
/** Generic WhatsApp-style chat bubble (not the trademark glyph). */
export const WhatsAppIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.1-4.4A8.5 8.5 0 1 1 20.5 12Z" />
    <path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5Z" />
  </svg>
);
export const GridIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <rect x="4" y="4" width="16" height="16" rx="1" />
    <path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />
  </svg>
);
export const ThreadIcon = ({ size, ...r }: P) => (
  <svg {...base(size, r)}>
    <path d="M4 20 18 6" />
    <ellipse cx="19" cy="5" rx="1" ry="2" transform="rotate(45 19 5)" />
    <path d="M18.5 4.5c2 2 1 5-2 5-4 0-4 6-9 6" />
  </svg>
);
