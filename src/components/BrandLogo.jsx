const BrandLogo = ({ size = 28 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-label="VibeStream logo"
  >
    <defs>
      <linearGradient id="vsGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1db954" />
        <stop offset="55%" stopColor="#10b981" />
        <stop offset="100%" stopColor="#38bdf8" />
      </linearGradient>
    </defs>
    <rect width="40" height="40" rx="12" fill="url(#vsGrad)" />
    <rect x="9.5" y="16" width="3.6" height="8" rx="1.8" fill="#071014" />
    <rect x="15.2" y="11" width="3.6" height="18" rx="1.8" fill="#071014" />
    <rect x="20.9" y="14" width="3.6" height="12" rx="1.8" fill="#071014" />
    <rect x="26.6" y="8.5" width="3.6" height="23" rx="1.8" fill="#071014" />
  </svg>
);

export default BrandLogo;
