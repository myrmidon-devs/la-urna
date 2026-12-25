/** Cada papeleta sale de un punto de la boca (x), con una inclinación (r) y una altura (h). */
const SLIPS = [
  { x: 142, r: -11, h: 74, c: '#fffaf2' },
  { x: 178, r: 11, h: 70, c: '#ffd23f' },
  { x: 160, r: -1, h: 86, c: '#fffaf2' },
  { x: 127, r: -19, h: 52, c: '#58b7ff' },
  { x: 193, r: 19, h: 52, c: '#fffaf2' },
];

/** La urna. `slips` (0 a 5) indica cuántas papeletas asoman. */
export function Urn({ slips = 5, className = '' }: { slips?: number; className?: string }) {
  return (
    <svg className={`urn ${className}`} viewBox="0 -14 320 314" aria-hidden="true">
      <defs>
        <clipPath id="urn-body">
          <path d="M98 108C58 128 42 168 50 210c9 46 55 74 110 74s101-28 110-74c8-42-8-82-48-102z" />
        </clipPath>
        <clipPath id="urn-mouth">
          <path d="M0-60h320V74H0z" />
        </clipPath>
      </defs>
      <ellipse cx="172" cy="292" rx="112" ry="8" fill="#2b0719" opacity=".35" />
      {/* Todo lo que queda por debajo del borde está dentro de la urna y no se ve. */}
      <g clipPath="url(#urn-mouth)">
        {SLIPS.slice(0, slips).map((s, i) => (
          <g key={i} className="slip-in" transform={`translate(${s.x} 76) rotate(${s.r})`}>
            <rect x="-18" y={-s.h} width="36" height={s.h + 14} rx="3" fill={s.c} />
            <path d={`M9 ${-s.h}h9v${s.h + 14}H9z`} fill="#2b0719" opacity=".1" />
            <path d={`M-10 ${-s.h + 14}h20M-10 ${-s.h + 24}h12`} stroke="#2b0719" strokeWidth="4" strokeLinecap="round" />
          </g>
        ))}
      </g>
      <g fill="none" strokeLinecap="round" strokeWidth="17">
        <path d="M106 98C48 78 14 128 58 172" stroke="#ff7d5c" />
        <path d="M214 98c58-20 92 30 48 74" stroke="#c93a27" />
      </g>
      <path d="M116 276h88l12 20H104z" fill="#c93a27" />
      <path d="M108 74h104c-6 14-4 26 12 38H96c16-12 18-24 12-38z" fill="#f04f35" />
      <path d="M176 74h36c-6 14-4 26 12 38h-36c-8-12-12-24-12-38z" fill="#c93a27" />
      <g clipPath="url(#urn-body)">
        <path d="M40 100h240v190H40z" fill="#ff5b3e" />
        <path d="M40 142h240v66H40z" fill="#ffd23f" />
        <path d="M20 208l24-52 24 52 24-52 24 52 24-52 24 52 24-52 24 52 24-52 24 52 24-52 24 52z" fill="#47102f" />
        <path d="M40 134h240v8H40zM40 208h240v8H40z" fill="#fffaf2" />
        {[72, 116, 160, 204, 248].map((x) => <circle key={x} cx={x} cy="238" r="9" fill="#58b7ff" />)}
        <path d="M214 96c34 60 18 142-46 194h122V96z" fill="#2b0719" opacity=".22" />
        <path d="M84 126c-22 24-28 58-20 92" fill="none" stroke="#fffaf2" strokeWidth="9" strokeLinecap="round" opacity=".6" />
      </g>
      <rect x="94" y="62" width="132" height="20" rx="10" fill="#ff7d5c" />
      <path d="M176 62h40a10 10 0 0 1 0 20h-40z" fill="#d9442f" />
    </svg>
  );
}
