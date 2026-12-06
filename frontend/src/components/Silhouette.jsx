// The fit picture: a tailor's-dummy figure, the garment drawn over it, and one band
// per body area coloured tight / good / loose. Hatching (tight) and dots (loose) repeat
// the meaning without colour. Pure SVG, drawn from the result's `areas`.
import { useId } from 'react';

const BODY = 'M92 48 L108 48 L109 62 Q126 66 140 72 Q154 78 157 96 L168 224 Q169 232 162 233 Q155 234 153 226 '
  + 'L140 126 L137 196 Q140 300 136 408 Q136 414 128 414 L112 414 Q106 414 106 408 L101 250 L99 250 L94 408 '
  + 'Q94 414 88 414 L72 414 Q64 414 64 408 Q60 300 63 196 L60 126 L47 226 Q45 234 38 233 Q31 232 32 224 '
  + 'L43 96 Q46 78 60 72 Q74 66 91 62 Z';

// outline = the garment shape; detail = seams; bands = [y0, y1, x0, x1] per area.
export const GARMENT_ART = {
  tee: {
    outline: 'M74 66 Q100 80 126 66 L156 78 L166 118 L146 126 L138 112 L138 232 L62 232 L62 112 L54 126 L34 118 L44 78 Z',
    detail: 'M74 66 Q100 88 126 66',
    bands: { shoulder: [70, 80, 44, 156], chest: [104, 128, 62, 138], waist: [160, 184, 62, 138], length: [220, 232, 62, 138] },
  },
  shirt: {
    outline: 'M76 64 L100 80 L124 64 L156 76 L172 226 L152 230 L139 122 L139 240 L61 240 L61 122 L48 230 L28 226 L44 76 Z',
    detail: 'M100 80 V240 M76 64 L90 90 L100 80 L110 90 L124 64',
    bands: { shoulder: [69, 79, 44, 156], chest: [104, 128, 61, 139], waist: [160, 184, 61, 139], length: [228, 240, 61, 139] },
  },
  jacket: {
    outline: 'M74 62 L100 112 L126 62 L158 76 L176 232 L154 236 L141 124 L141 252 L59 252 L59 124 L46 236 L24 232 L42 76 Z',
    detail: 'M100 112 V252 M74 62 L82 96 L100 112 L118 96 L126 62 M70 196 H86 M114 196 H130',
    bands: { shoulder: [68, 78, 42, 158], chest: [112, 136, 59, 141], waist: [164, 188, 59, 141], length: [240, 252, 59, 141] },
  },
  jeans: {
    outline: 'M62 190 L138 190 L140 406 L108 406 L100 252 L92 406 L60 406 Z',
    detail: 'M100 204 V250 M66 210 Q78 216 82 204 M134 210 Q122 216 118 204',
    bands: { waist: [190, 204, 58, 142], hips: [214, 238, 58, 142], inseam: [392, 406, 58, 142] },
  },
  dress: {
    outline: 'M78 64 Q100 82 122 64 L136 74 L132 112 L131 176 Q150 250 160 322 L40 322 Q50 250 69 176 L68 112 L64 74 Z',
    detail: 'M69 176 Q100 184 131 176',
    bands: { chest: [100, 124, 36, 164], waist: [160, 182, 36, 164], hips: [204, 228, 36, 164], length: [310, 322, 36, 164] },
  },
};

export function GarmentIcon({ garment }) {
  const art = GARMENT_ART[garment];
  const box = garment === 'jeans' ? '40 180 120 236' : garment === 'dress' ? '20 54 160 278' : '14 52 172 210';
  return <svg viewBox={box} aria-hidden="true"><path className="gicon" d={art.outline} /></svg>;
}

export default function Silhouette({ garment, areas, title }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const art = GARMENT_ART[garment] || GARMENT_ART.tee;
  const drawn = areas.filter((a) => art.bands[a.area]);
  return (
    <svg viewBox="0 0 284 428" role="img" aria-label={title}>
      <defs>
        <clipPath id={`${uid}g`}><path d={art.outline} /></clipPath>
        <pattern id={`${uid}h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path className="sil-hatch" d="M0 0V6" />
        </pattern>
        <pattern id={`${uid}d`} width="6" height="6" patternUnits="userSpaceOnUse">
          <circle className="sil-dots" cx="3" cy="3" r="1.1" />
        </pattern>
      </defs>
      <path className="sil-rule" d={`M10 12V418 ${Array.from({ length: 30 }, (_, i) => `M10 ${12 + i * 14}h${i % 5 === 0 ? 9 : 5}`).join(' ')}`} />
      <ellipse className="sil-body" cx="100" cy="29" rx="15" ry="18" />
      <path className="sil-body" d={BODY} />
      <path className="sil-garment" d={art.outline} />
      <g clipPath={`url(#${uid}g)`}>
        {drawn.map((a) => {
          const [y0, y1, x0, x1] = art.bands[a.area];
          return (
            <g key={a.area}>
              <rect className={`band-${a.band} band-l${a.level}`} x={x0} y={y0} width={x1 - x0} height={y1 - y0} />
              {a.band !== 'good' && (
                <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={`url(#${uid}${a.band === 'tight' ? 'h' : 'd'})`} />
              )}
            </g>
          );
        })}
      </g>
      <path className="sil-detail" d={art.detail} />
      <path className="sil-garment sil-outline" d={art.outline} />
      {drawn.map((a) => {
        const [y0, y1, , x1] = art.bands[a.area];
        const y = (y0 + y1) / 2;
        return (
          <g key={a.area}>
            <path className="sil-leader" d={`M${x1 + 3} ${y}H184`} />
            <circle className={`band-${a.band}`} cx="184" cy={y} r="2.5" />
            <text className="sil-label" x="191" y={y - 1}>{a.label}</text>
            <text className="sil-word" x="191" y={y + 11}>{a.word}</text>
          </g>
        );
      })}
    </svg>
  );
}
