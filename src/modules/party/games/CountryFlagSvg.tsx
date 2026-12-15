export function CountryFlagSvg({
  iso2,
  colors = ['#2563EB', '#FFFFFF', '#0EA5E9'],
}: {
  iso2?: string;
  colors?: string[];
}) {
  const code = (iso2 || '').toUpperCase();
  const c0 = colors[0] || '#2563EB';
  const c1 = colors[1] || '#FFFFFF';
  const c2 = colors[2] || '#0EA5E9';

  const renderFlagGraphic = () => {
    switch (code) {
      case 'JP':
        return (
          <>
            <rect width="120" height="80" fill="#FFFFFF" />
            <circle cx="60" cy="40" r="22" fill="#BC002D" />
          </>
        );
      case 'CH':
        return (
          <>
            <rect width="120" height="80" fill="#D52B1E" />
            <rect x="50" y="16" width="20" height="48" fill="#FFFFFF" rx="2" />
            <rect x="36" y="30" width="48" height="20" fill="#FFFFFF" rx="2" />
          </>
        );
      case 'BR':
        return (
          <>
            <rect width="120" height="80" fill="#009C3B" />
            <polygon points="60,10 108,40 60,70 12,40" fill="#FFDF00" />
            <circle cx="60" cy="40" r="16" fill="#002776" />
          </>
        );
      case 'NO':
        return (
          <>
            <rect width="120" height="80" fill="#BA0C2F" />
            <rect x="32" y="0" width="18" height="80" fill="#FFFFFF" />
            <rect x="0" y="31" width="120" height="18" fill="#FFFFFF" />
            <rect x="36" y="0" width="10" height="80" fill="#00205B" />
            <rect x="0" y="35" width="120" height="10" fill="#00205B" />
          </>
        );
      case 'GR':
        return (
          <>
            <rect width="120" height="80" fill="#0D5EAF" />
            <rect x="0" y="10" width="120" height="9" fill="#FFFFFF" />
            <rect x="0" y="28" width="120" height="9" fill="#FFFFFF" />
            <rect x="0" y="46" width="120" height="9" fill="#FFFFFF" />
            <rect x="0" y="64" width="120" height="9" fill="#FFFFFF" />
            <rect x="0" y="0" width="46" height="44" fill="#0D5EAF" />
            <rect x="19" y="0" width="8" height="44" fill="#FFFFFF" />
            <rect x="0" y="18" width="46" height="8" fill="#FFFFFF" />
          </>
        );
      case 'GB':
        return (
          <>
            <rect width="120" height="80" fill="#012169" />
            <line x1="0" y1="0" x2="120" y2="80" stroke="#FFFFFF" strokeWidth="14" />
            <line x1="120" y1="0" x2="0" y2="80" stroke="#FFFFFF" strokeWidth="14" />
            <line x1="0" y1="0" x2="120" y2="80" stroke="#C8102E" strokeWidth="6" />
            <line x1="120" y1="0" x2="0" y2="80" stroke="#C8102E" strokeWidth="6" />
            <rect x="48" y="0" width="24" height="80" fill="#FFFFFF" />
            <rect x="0" y="28" width="120" height="24" fill="#FFFFFF" />
            <rect x="53" y="0" width="14" height="80" fill="#C8102E" />
            <rect x="0" y="33" width="120" height="14" fill="#C8102E" />
          </>
        );
      case 'US':
        return (
          <>
            <rect width="120" height="80" fill="#B22234" />
            {[10, 26, 42, 58, 72].map((y) => (
              <rect key={y} x="0" y={y} width="120" height="8" fill="#FFFFFF" />
            ))}
            <rect x="0" y="0" width="54" height="44" fill="#3C3B6E" />
            <circle cx="14" cy="14" r="2.5" fill="#FFFFFF" />
            <circle cx="27" cy="14" r="2.5" fill="#FFFFFF" />
            <circle cx="40" cy="14" r="2.5" fill="#FFFFFF" />
            <circle cx="20" cy="28" r="2.5" fill="#FFFFFF" />
            <circle cx="34" cy="28" r="2.5" fill="#FFFFFF" />
          </>
        );
      case 'FR':
      case 'IT':
      case 'MX':
      case 'PE':
      case 'CA':
      case 'PT':
        return (
          <>
            <rect x="0" y="0" width="40" height="80" fill={c0} />
            <rect x="40" y="0" width="40" height="80" fill={c1} />
            <rect x="80" y="0" width="40" height="80" fill={c2} />
            {code === 'CA' && <polygon points="60,22 66,38 78,36 68,46 72,58 60,50 48,58 52,46 42,36 54,38" fill="#FF0000" />}
            {(code === 'MX' || code === 'PT') && <circle cx={code === 'PT' ? 40 : 60} cy="40" r="9" fill="#D97706" />}
          </>
        );
      case 'AU':
        return (
          <>
            <rect width="120" height="80" fill="#00008B" />
            <rect x="0" y="0" width="56" height="40" fill="#012169" />
            <line x1="0" y1="0" x2="56" y2="40" stroke="#FFFFFF" strokeWidth="6" />
            <line x1="56" y1="0" x2="0" y2="40" stroke="#FFFFFF" strokeWidth="6" />
            <rect x="23" y="0" width="10" height="40" fill="#FFFFFF" />
            <rect x="0" y="15" width="56" height="10" fill="#FFFFFF" />
            <rect x="25" y="0" width="6" height="40" fill="#C8102E" />
            <rect x="0" y="17" width="56" height="6" fill="#C8102E" />
            <circle cx="88" cy="24" r="4" fill="#FFFFFF" />
            <circle cx="98" cy="44" r="3.5" fill="#FFFFFF" />
            <circle cx="80" cy="58" r="4" fill="#FFFFFF" />
          </>
        );
      case 'KR':
        return (
          <>
            <rect width="120" height="80" fill="#FFFFFF" />
            <circle cx="60" cy="40" r="18" fill="#CD2E3A" />
            <path d="M42 40 A18 18 0 0 0 78 40 Z" fill="#0047A0" />
            <rect x="20" y="16" width="16" height="3" fill="#111827" transform="rotate(-35 28 18)" />
            <rect x="84" y="16" width="16" height="3" fill="#111827" transform="rotate(35 92 18)" />
          </>
        );
      case 'CL':
        return (
          <>
            <rect x="0" y="0" width="120" height="40" fill="#FFFFFF" />
            <rect x="0" y="40" width="120" height="40" fill="#D52B1E" />
            <rect x="0" y="0" width="44" height="40" fill="#0039A6" />
            <polygon points="22,11 25,19 33,19 26,24 29,31 22,26 15,31 18,24 11,19 19,19" fill="#FFFFFF" />
          </>
        );
      case 'MA':
        return (
          <>
            <rect width="120" height="80" fill="#C1272D" />
            <polygon
              points="60,22 66,38 82,38 69,47 74,62 60,53 46,62 51,47 38,38 54,38"
              fill="none"
              stroke="#006233"
              strokeWidth="4"
            />
          </>
        );
      case 'ES':
        return (
          <>
            <rect x="0" y="0" width="120" height="20" fill="#AA151B" />
            <rect x="0" y="20" width="120" height="40" fill="#F1BF00" />
            <rect x="0" y="60" width="120" height="20" fill="#AA151B" />
            <rect x="28" y="28" width="14" height="22" rx="4" fill="#AA151B" fillOpacity="0.85" />
          </>
        );
      case 'AR':
        return (
          <>
            <rect x="0" y="0" width="120" height="27" fill="#74ACDF" />
            <rect x="0" y="27" width="120" height="26" fill="#FFFFFF" />
            <rect x="0" y="53" width="120" height="27" fill="#74ACDF" />
            <circle cx="60" cy="40" r="8" fill="#F6B40E" />
          </>
        );
      default:
        // Clean 3 horizontal stripes (DE, CO, NL, EG, IN, etc.)
        return (
          <>
            <rect x="0" y="0" width="120" height={code === 'CO' ? 40 : 27} fill={c0} />
            <rect x="0" y={code === 'CO' ? 40 : 27} width="120" height={code === 'CO' ? 20 : 26} fill={c1} />
            <rect x="0" y={code === 'CO' ? 60 : 53} width="120" height={code === 'CO' ? 20 : 27} fill={c2} />
            {code === 'IN' && <circle cx="60" cy="40" r="9" fill="none" stroke="#000080" strokeWidth="2.5" />}
            {code === 'EG' && <circle cx="60" cy="40" r="7" fill="#C09300" />}
          </>
        );
    }
  };

  return (
    <div className="inline-block rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-700 shadow-sm w-36 h-24 shrink-0">
      <svg viewBox="0 0 120 80" className="w-full h-full" role="img" aria-label="Bandera del país oculto">
        {renderFlagGraphic()}
      </svg>
    </div>
  );
}
