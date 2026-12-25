
const svgProps = (size = 14, strokeWidth = 1.55) => ({
  width: size,
  height: size,
  viewBox: "0 0 16 16",
  fill: "none",
  stroke: "currentColor",
  strokeWidth,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": "true",
});

export function LinkIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.55)}>
      <path d="M6.7 9.3 9.3 6.7" />
      <path d="M5.5 11.5 4.4 12.6a2.3 2.3 0 0 1-3.25-3.25l1.6-1.6a2.3 2.3 0 0 1 3.25 0" />
      <path d="M10.5 4.5 11.6 3.4a2.3 2.3 0 0 1 3.25 3.25l-1.6 1.6a2.3 2.3 0 0 1-3.25 0" />
    </svg>
  );
}

export function PinIcon({ size = 13, filled = false }) {
  return (
    <svg {...svgProps(size, 1.45)}>
      <path
        fill={filled ? "currentColor" : "none"}
        d="M9.6 2.6 13.4 6.4l-1.1 1.1-.8-.2-2.2 2.2.3 1.4-1 1-2.5-2.5-2.9 2.9-.5-.5 2.9-2.9-2.5-2.5 1-1 1.4.3 2.2-2.2-.2-.8 1.1-1.1Z"
      />
    </svg>
  );
}

export function ResetSizeIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M5.5 2.5H3.8A1.3 1.3 0 0 0 2.5 3.8v1.7M10.5 2.5h1.7a1.3 1.3 0 0 1 1.3 1.3v1.7M5.5 13.5H3.8a1.3 1.3 0 0 1-1.3-1.3v-1.7M10.5 13.5h1.7a1.3 1.3 0 0 0 1.3-1.3v-1.7" />
      <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function DockBottomRightIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2.2" />
      <rect x="7.8" y="7.8" width="4.2" height="4.2" rx="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function MinimizeIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.6)}>
      <path d="M3.5 8.5h9" />
    </svg>
  );
}

export function PopToTabIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M9.5 2.75h3.75V6.5" />
      <path d="M13.25 2.75 7.5 8.5" />
      <path d="M12.5 9.2v2.3a1.75 1.75 0 0 1-1.75 1.75H4.5a1.75 1.75 0 0 1-1.75-1.75V5.25A1.75 1.75 0 0 1 4.5 3.5h2.3" />
    </svg>
  );
}

export function CloseIcon16({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.6)}>
      <path d="M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8" />
    </svg>
  );
}

export function ChevronDownIcon({ size = 12 }) {
  return (
    <svg {...svgProps(size, 1.7)}>
      <path d="M4.5 6.25 8 9.75l3.5-3.5" />
    </svg>
  );
}

export function ChevronRightIcon({ size = 12 }) {
  return (
    <svg {...svgProps(size, 1.7)}>
      <path d="M6.25 4.5 9.75 8l-3.5 3.5" />
    </svg>
  );
}

export function ChevronLeftIcon({ size = 12 }) {
  return (
    <svg {...svgProps(size, 1.7)}>
      <path d="M9.75 4.5 6.25 8l3.5 3.5" />
    </svg>
  );
}

export function BackArrowIcon({ size = 14 }) {
  return (
    <svg {...svgProps(size, 1.6)}>
      <path d="M12.5 8H3.75M7.25 4.5 3.75 8l3.5 3.5" />
    </svg>
  );
}

export function ForwardArrowIcon({ size = 14 }) {
  return (
    <svg {...svgProps(size, 1.6)}>
      <path d="M3.5 8h8.75M8.75 4.5 12.25 8l-3.5 3.5" />
    </svg>
  );
}

export function ReloadIcon({ size = 14 }) {
  return (
    <svg {...svgProps(size, 1.55)}>
      <path d="M13 8a5 5 0 1 1-1.35-3.42" />
      <path d="M13 3.2v2.7h-2.7" />
    </svg>
  );
}

export function SplitPanesIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M8 2.5v11" />
    </svg>
  );
}

export function GridWorkspaceIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <rect x="2" y="2.5" width="5" height="5" rx="1.2" />
      <rect x="9" y="2.5" width="5" height="5" rx="1.2" />
      <rect x="2" y="9" width="5" height="4.5" rx="1.2" />
      <rect x="9" y="9" width="5" height="4.5" rx="1.2" />
    </svg>
  );
}

export function GlobeIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <circle cx="8" cy="8" r="5.75" />
      <path d="M2.3 8h11.4M8 2.25c1.8 1.6 1.8 9.9 0 11.5M8 2.25c-1.8 1.6-1.8 9.9 0 11.5" />
    </svg>
  );
}

export function FolderIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M2.5 4.2a1 1 0 0 1 1-1h2.9l1.3 1.5h4.8a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V4.2Z" />
    </svg>
  );
}

export function CopyIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <rect x="5" y="5" width="8" height="8" rx="1.5" />
      <path d="M3 10.5V4a1 1 0 0 1 1-1h6.5" />
    </svg>
  );
}

export function PlusIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.6)}>
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  );
}

export function IncognitoIcon16({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M2 8.5h12M4.2 8.5l1-4h5.6l1 4" />
      <circle cx="5.5" cy="11.5" r="1.5" />
      <circle cx="10.5" cy="11.5" r="1.5" />
    </svg>
  );
}

export function HistoryIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <circle cx="8" cy="8" r="5.75" />
      <path d="M8 4.8V8l2.2 1.4" />
    </svg>
  );
}

export function KeyIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <circle cx="5.6" cy="8" r="2.5" />
      <path d="M8.1 8H14M11.6 8v2.2M13.5 8v1.6" />
    </svg>
  );
}

export function ShieldIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M8 2 3 4v4c0 3.2 2.2 5.4 5 6 2.8-.6 5-2.8 5-6V4L8 2Z" />
    </svg>
  );
}

export function NotesIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M4 2.5h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM5.5 6h5M5.5 8.5h5M5.5 11h3" />
    </svg>
  );
}

export function PuzzleIcon16({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M6.5 3a1.5 1.5 0 0 1 3 0h2a1 1 0 0 1 1 1v2a1.5 1.5 0 0 1 0 3v2a1 1 0 0 1-1 1h-2a1.5 1.5 0 0 0-3 0h-2a1 1 0 0 1-1-1v-2a1.5 1.5 0 0 0 0-3V4a1 1 0 0 1 1-1h2Z" />
    </svg>
  );
}

export function BookmarkIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M4 2.5h8a.8.8 0 0 1 .8.8v10.2L8 10.6l-4.8 2.9V3.3a.8.8 0 0 1 .8-.8Z" />
    </svg>
  );
}

export function SlidersIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M3 5h10M3 11h10" />
      <circle cx="6" cy="5" r="1.5" fill="var(--surface, #141418)" />
      <circle cx="10.5" cy="11" r="1.5" fill="var(--surface, #141418)" />
    </svg>
  );
}

export function PlayIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M5 4.2 12 8l-7 3.8V4.2Z" />
    </svg>
  );
}

export function SettingsGearIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.45)}>
      <circle cx="8" cy="8" r="2.2" />
      <path d="M12.9 9.9a1.1 1.1 0 0 0 .22 1.2l.04.04a1.33 1.33 0 0 1-1.88 1.88l-.04-.04a1.1 1.1 0 0 0-1.2-.22 1.1 1.1 0 0 0-.67 1v.11a1.33 1.33 0 0 1-2.66 0v-.06a1.1 1.1 0 0 0-.72-1 1.1 1.1 0 0 0-1.2.22l-.04.04a1.33 1.33 0 0 1-1.88-1.88l.04-.04a1.1 1.1 0 0 0 .22-1.2 1.1 1.1 0 0 0-1-.67H2a1.33 1.33 0 0 1 0-2.66h.06a1.1 1.1 0 0 0 1-.72 1.1 1.1 0 0 0-.22-1.2l-.04-.04a1.33 1.33 0 1 1 1.88-1.88l.04.04a1.1 1.1 0 0 0 1.2.22h.05a1.1 1.1 0 0 0 .67-1V2a1.33 1.33 0 0 1 2.66 0v.06a1.1 1.1 0 0 0 .67 1 1.1 1.1 0 0 0 1.2-.22l.04-.04a1.33 1.33 0 1 1 1.88 1.88l-.04.04a1.1 1.1 0 0 0-.22 1.2v.05a1.1 1.1 0 0 0 1 .67H14a1.33 1.33 0 0 1 0 2.66h-.06a1.1 1.1 0 0 0-1 .67Z" />
    </svg>
  );
}

export function SidePanelIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <rect x="2" y="2.5" width="12" height="11" rx="2" />
      <path d="M10 2.5v11" />
    </svg>
  );
}

export function CheckIcon({ size = 10 }) {
  return (
    <svg {...svgProps(size, 2.1)}>
      <path d="M3 8.3 6.5 11.8 13 4.5" />
    </svg>
  );
}

export function IndeterminateIcon({ size = 10 }) {
  return (
    <svg {...svgProps(size, 2.1)}>
      <path d="M3.5 8h9" />
    </svg>
  );
}

export function RenameIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="m10.5 3.2 2.3 2.3-7.3 7.3-2.8.5.5-2.8 7.3-7.3Z" />
    </svg>
  );
}

export function UploadIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M8 10.5V3M5 5.8 8 2.8l3 3M3 11.2v1.3a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-1.3" />
    </svg>
  );
}

export function PrinterIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M4.5 5.5V2.8h7v2.7M4.5 11H3a1 1 0 0 1-1-1V6.8a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1V10a1 1 0 0 1-1 1h-1.5" />
      <rect x="4.5" y="9" width="7" height="4.2" rx="0.8" />
    </svg>
  );
}

export function CastIcon({ size = 13 }) {
  return (
    <svg {...svgProps(size, 1.5)}>
      <path d="M2.5 5.5V4a1.2 1.2 0 0 1 1.2-1.2h8.6A1.2 1.2 0 0 1 13.5 4v8a1.2 1.2 0 0 1-1.2 1.2H9.5" />
      <path d="M2.5 12.8h.01M2.5 10.3a2.5 2.5 0 0 1 2.5 2.5M2.5 7.8a5 5 0 0 1 5 5" />
    </svg>
  );
}
