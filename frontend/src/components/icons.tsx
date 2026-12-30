// Small stroke icons (24×24). Decorative: always aria-hidden.

function Icon({ children, className = "size-5" }: { children: React.ReactNode; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

type P = { className?: string };

export const PlusIcon = (p: P) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const FolderIcon = (p: P) => (
  <Icon {...p}><path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.6l2 2h7.4a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" /></Icon>
);
export const LibraryIcon = (p: P) => (
  <Icon {...p}><path d="M5 4.5h3v15H5zM10 4.5h3v15h-3zM15.2 5.3l2.9-.8 3.4 14.2-2.9.8z" /></Icon>
);
export const BookmarkIcon = (p: P) => <Icon {...p}><path d="M7 4.5h10v15l-5-3.5-5 3.5z" /></Icon>;
export const LockIcon = (p: P) => (
  <Icon {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
);
export const SettingsIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Icon>
);
export const LogoutIcon = (p: P) => (
  <Icon {...p}><path d="M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4M10 16l-4-4 4-4M6 12h10" /></Icon>
);
export const ShieldIcon = (p: P) => (
  <Icon {...p}><path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6z" /><path d="m9 12 2 2 4-4" /></Icon>
);
export const HomeIcon = (p: P) => (
  <Icon {...p}><path d="M4 11 12 4.500l8 6.500v7a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 18z" /><path d="M9.500 19.500v-5h5v5" /></Icon>
);
export const SidebarIcon = (p: P) => (
  <Icon {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M9 4.5v15" /></Icon>
);
export const MenuIcon = (p: P) => <Icon {...p}><path d="M4 7h16M4 12h16M4 17h16" /></Icon>;
export const CloseIcon = (p: P) => <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>;
export const SearchIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Icon>
);
export const UploadIcon = (p: P) => <Icon {...p}><path d="M12 15V4.5M7.5 9 12 4.5 16.5 9M5 15v3.5h14V15" /></Icon>;
export const DownloadIcon = (p: P) => <Icon {...p}><path d="M12 4.5V15M7.5 10.5 12 15l4.5-4.5M5 19h14" /></Icon>;
export const FileIcon = (p: P) => (
  <Icon {...p}><path d="M7 3.5h7l4 4v13H7zM14 3.5v4h4" /></Icon>
);
export const QuoteIcon = (p: P) => (
  <Icon {...p}><path d="M9.5 7.5H6.5v4h3v3.5a2 2 0 0 1-2 2M17.5 7.5h-3v4h3v3.5a2 2 0 0 1-2 2" /></Icon>
);
export const BookIcon = (p: P) => (
  <Icon {...p}><path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H18v14H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H18M9 8h5" /></Icon>
);
export const CheckListIcon = (p: P) => (
  <Icon {...p}><path d="m4.5 7 1.5 1.5L9 5.5M4.5 15l1.5 1.5L9 13.5M12 7h7.5M12 15h7.5" /></Icon>
);
export const ChatIcon = (p: P) => (
  <Icon {...p}><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-7.5L7 20v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5z" /></Icon>
);
export const RepoIcon = (p: P) => (
  <Icon {...p}>
    <ellipse cx="12" cy="6" rx="7" ry="2.5" />
    <path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
  </Icon>
);
export const UserIcon = (p: P) => (
  <Icon {...p}><circle cx="12" cy="8.5" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></Icon>
);
export const ArrowUpIcon = (p: P) => <Icon {...p}><path d="M12 19V5M6 11l6-6 6 6" /></Icon>;
export const SendIcon = (p: P) => <Icon {...p}><path d="M4.5 12 20 4.5 15.5 20l-3-6.5zM12.5 13.5 20 4.5" /></Icon>;
export const SparkIcon = (p: P) => (
  <Icon {...p}><path d="M12 3.5 13.8 10.2 20.5 12l-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8z" /></Icon>
);
export const ArrowRightIcon = (p: P) => <Icon {...p}><path d="M5 12h14M13 6l6 6-6 6" /></Icon>;
export const BellIcon = (p: P) => (
  <Icon {...p}>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" />
    <path d="M10 20.5a2 2 0 0 0 4 0" />
  </Icon>
);
export const UniversityIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3.5 9 12 4.5 20.5 9" />
    <path d="M5.5 10v7M9.5 10v7M14.5 10v7M18.5 10v7M3.5 19.5h17" />
  </Icon>
);
export const UsersIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="9" cy="8.5" r="3" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.2A5.5 5.5 0 0 1 20.5 19" />
  </Icon>
);
export const CardIcon = (p: P) => (
  <Icon {...p}>
    <rect x="3.5" y="5.5" width="17" height="13" rx="2" />
    <path d="M3.5 10h17M7 15h3" />
  </Icon>
);
export const ChartIcon = (p: P) => (
  <Icon {...p}><path d="M4 19.5h16M7 16v-4M12 16V7M17 16v-7" /></Icon>
);
export const GaugeIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4.5 16.5a7.5 7.5 0 1 1 15 0" />
    <path d="m12 16.5 3.5-4.5" />
  </Icon>
);
export const ActivityIcon = (p: P) => (
  <Icon {...p}><path d="M3.5 12h4l2.5-6 4 12 2.5-6h4" /></Icon>
);
export const GraduationIcon = (p: P) => (
  <Icon {...p}>
    <path d="M2.5 9.5 12 5l9.5 4.5L12 14z" />
    <path d="M6.5 11.5v4c1.5 1.6 3.3 2.4 5.5 2.4s4-.8 5.5-2.4v-4M21.5 9.5v5" />
  </Icon>
);
export const PresenterIcon = (p: P) => (
  <Icon {...p}>
    <rect x="3.5" y="4" width="17" height="11" rx="1.5" />
    <path d="M8 19.5 12 15l4 4.5M7.5 8h6M7.5 11h4" />
  </Icon>
);
export const BriefcaseIcon = (p: P) => (
  <Icon {...p}>
    <rect x="3" y="7" width="18" height="13" rx="2" />
    <path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 13h18" />
  </Icon>
);
export const CheckIcon = (p: P) => <Icon {...p}><path d="m5 12.5 4.5 4L19 7.5" /></Icon>;
export const FormIcon = (p: P) => (
  <Icon {...p}><rect x="5" y="3.5" width="14" height="17" rx="2" /><path d="M8.5 8h7M8.5 12h7M8.5 16h4" /></Icon>
);
export const EyeIcon = (p: P) => (
  <Icon {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></Icon>
);
export const LinkIcon = (p: P) => (
  <Icon {...p}><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" /></Icon>
);
export const CopyIcon = (p: P) => (
  <Icon {...p}><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></Icon>
);
export const TrashIcon = (p: P) => (
  <Icon {...p}><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5" /></Icon>
);
export const GripIcon = (p: P) => (
  <Icon {...p}><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth="3" /></Icon>
);
export const ChevronUpIcon = (p: P) => <Icon {...p}><path d="m6 15 6-6 6 6" /></Icon>;
export const ChevronDownIcon = (p: P) => <Icon {...p}><path d="m6 9 6 6 6-6" /></Icon>;
export const PinIcon = (p: P) => <Icon {...p}><path d="M9 4h6l-1 5 3 3v2H7v-2l3-3zM12 14v6" /></Icon>;
export const MoreVerticalIcon = (p: P) => <Icon {...p}><path d="M12 5.5h.01M12 12h.01M12 18.5h.01" strokeWidth={3} /></Icon>;
export const PencilIcon = (p: P) => <Icon {...p}><path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" /></Icon>;
export const PaletteIcon = (p: P) => (
  <Icon {...p}><path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.1 0 1.7-.8 1.7-1.6 0-1.3-1.2-1.6-1.2-2.7 0-.8.6-1.4 1.5-1.4h2.3a4.2 4.2 0 0 0 4.2-4.2C20.5 6.8 16.7 3.5 12 3.5z" /><path d="M7.5 11h.01M10 7.5h.01M14.5 7.5h.01" strokeWidth="2.6" /></Icon>
);
export const ImageIcon = (p: P) => (
  <Icon {...p}><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4.5 4 3.5 2.5-2 4.5 3.5" /></Icon>
);
export const RefreshIcon = (p: P) => (
  <Icon {...p}><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4" /></Icon>
);
