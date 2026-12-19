// Original, generated demo photography: garment silhouettes in African-print-
// inspired fabrics on a studio backdrop. No stock or third-party imagery.
import sharp from "sharp";

export type Garment = "kaftan" | "gown" | "agbada" | "blouse" | "senator" | "pattern" | "hoop" | "wrapper";
export type Fabric = "circles" | "stripes" | "chevron" | "dots" | "solid" | "adire" | "diamonds";

export interface ArtSpec {
  garment: Garment;
  fabric: Fabric;
  base: string;
  accent: string;
  trim: string;
  backdrop: [string, string];
  seed: number;
  view?: 0 | 1 | 2; // alternate angles for carousels
}

const W = 1080;
const H = 1350;

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function fabricDef(id: string, f: Fabric, base: string, accent: string, trim: string, r: () => number) {
  const size = 40 + Math.floor(r() * 50);
  switch (f) {
    case "circles":
      return `<pattern id="${id}" width="${size * 2}" height="${size * 2}" patternUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="${base}"/>
        <circle cx="${size}" cy="${size}" r="${size * 0.8}" fill="none" stroke="${accent}" stroke-width="${size * 0.22}"/>
        <circle cx="${size}" cy="${size}" r="${size * 0.32}" fill="${trim}"/>
        <circle cx="0" cy="0" r="${size * 0.3}" fill="${accent}"/><circle cx="${size * 2}" cy="${size * 2}" r="${size * 0.3}" fill="${accent}"/>
        <circle cx="${size * 2}" cy="0" r="${size * 0.3}" fill="${accent}"/><circle cx="0" cy="${size * 2}" r="${size * 0.3}" fill="${accent}"/>
      </pattern>`;
    case "stripes":
      return `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(${Math.floor(r() * 4) * 45})">
        <rect width="100%" height="100%" fill="${base}"/>
        <rect width="${size * 0.35}" height="${size}" fill="${accent}"/>
        <rect x="${size * 0.5}" width="${size * 0.08}" height="${size}" fill="${trim}"/>
      </pattern>`;
    case "chevron":
      return `<pattern id="${id}" width="${size * 1.6}" height="${size}" patternUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="${base}"/>
        <path d="M0 ${size * 0.7} L${size * 0.8} ${size * 0.2} L${size * 1.6} ${size * 0.7}" fill="none" stroke="${accent}" stroke-width="${size * 0.22}"/>
        <path d="M0 ${size} L${size * 0.8} ${size * 0.5} L${size * 1.6} ${size}" fill="none" stroke="${trim}" stroke-width="${size * 0.06}"/>
      </pattern>`;
    case "dots":
      return `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="${base}"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${size * 0.16}" fill="${accent}"/>
        <circle cx="0" cy="0" r="${size * 0.08}" fill="${trim}"/>
      </pattern>`;
    case "adire":
      return `<pattern id="${id}" width="${size * 2}" height="${size * 2}" patternUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="${base}"/>
        <g fill="none" stroke="${accent}" stroke-width="${size * 0.08}" opacity="0.9">
          <circle cx="${size}" cy="${size}" r="${size * 0.25}"/><circle cx="${size}" cy="${size}" r="${size * 0.5}"/><circle cx="${size}" cy="${size}" r="${size * 0.75}"/>
        </g>
        <path d="M0 0 L${size * 2} ${size * 2} M${size * 2} 0 L0 ${size * 2}" stroke="${accent}" stroke-width="${size * 0.04}" opacity="0.6"/>
      </pattern>`;
    case "diamonds":
      return `<pattern id="${id}" width="${size}" height="${size * 1.4}" patternUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="${base}"/>
        <path d="M${size / 2} 0 L${size} ${size * 0.7} L${size / 2} ${size * 1.4} L0 ${size * 0.7} Z" fill="${accent}"/>
        <path d="M${size / 2} ${size * 0.35} L${size * 0.75} ${size * 0.7} L${size / 2} ${size * 1.05} L${size * 0.25} ${size * 0.7} Z" fill="${trim}"/>
      </pattern>`;
    case "solid":
    default:
      return `<pattern id="${id}" width="40" height="40" patternUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill="${base}"/>
        <path d="M0 40 L40 0" stroke="#000" stroke-opacity="0.04" stroke-width="2"/>
      </pattern>`;
  }
}

// Silhouettes are drawn in a 1080×1350 frame, centred.
function silhouette(g: Garment, trim: string): string {
  const fill = `fill="url(#fab)" stroke="rgba(0,0,0,0.25)" stroke-width="3"`;
  const embroidery = (d: string) =>
    `<path d="${d}" fill="none" stroke="${trim}" stroke-width="7" stroke-linecap="round" stroke-dasharray="2 12"/>
     <path d="${d}" fill="none" stroke="${trim}" stroke-width="3" opacity="0.8"/>`;
  switch (g) {
    case "kaftan":
      return `<path ${fill} d="M470 250 Q540 290 610 250 L700 262 L930 420 L880 560 L740 470 L760 1170 L320 1170 L340 470 L200 560 L150 420 L380 262 Z"/>
        ${embroidery("M470 250 Q540 300 610 250 M540 290 L540 620")}
        ${embroidery("M150 420 L200 560 M930 420 L880 560")}`;
    case "gown":
      return `<path ${fill} d="M460 250 Q540 300 620 250 L650 270 L640 560 Q760 800 860 1180 L220 1180 Q320 800 440 560 L430 270 Z"/>
        ${embroidery("M440 560 Q540 600 640 560")}
        <path d="M430 270 L370 380 L420 400 L450 300 M650 270 L710 380 L660 400 L630 300" ${fill}/>`;
    case "agbada":
      return `<path ${fill} d="M480 240 Q540 280 600 240 L640 250 L1000 520 L940 900 L760 820 L760 1180 L320 1180 L320 820 L140 900 L80 520 L440 250 Z"/>
        ${embroidery("M480 240 Q540 290 600 240 M470 300 Q540 420 610 300 M540 330 L540 700 M500 360 Q540 520 580 360")}`;
    case "blouse":
      return `<path ${fill} d="M470 330 Q540 380 610 330 L700 350 Q820 360 850 470 L760 540 L720 500 L730 820 L350 820 L360 500 L320 540 L230 470 Q260 360 380 350 Z"/>
        ${embroidery("M470 330 Q540 390 610 330 M360 780 L720 780")}
        <path d="M350 820 L730 820 L780 1150 L300 1150 Z" fill="rgba(20,20,20,0.85)"/>`;
    case "senator":
      return `<path ${fill} d="M480 250 L540 300 L600 250 L700 270 L800 420 L770 820 L700 830 L690 900 L390 900 L380 830 L310 820 L280 420 L380 270 Z"/>
        ${embroidery("M480 250 L540 300 L600 250 M540 300 L540 600 M560 330 L620 330")}
        <path d="M400 900 L680 900 L670 1190 L560 1190 L540 980 L520 1190 L410 1190 Z" fill="url(#fab)" opacity="0.9" stroke="rgba(0,0,0,0.25)" stroke-width="3"/>`;
    case "wrapper":
      return `<path ${fill} d="M300 300 Q540 240 780 300 L820 1150 Q540 1200 260 1150 Z"/>
        ${embroidery("M300 300 Q540 240 780 300 M280 700 Q540 650 800 700")}`;
    case "pattern":
      return `<rect x="210" y="200" width="660" height="950" rx="10" fill="#fbf7ee" stroke="rgba(0,0,0,0.15)" stroke-width="3"/>
        <g fill="url(#fab)" opacity="0.18"><rect x="210" y="200" width="660" height="950"/></g>
        <g fill="none" stroke="#3b3b3b" stroke-width="4" stroke-dasharray="18 10">
          <path d="M300 300 L520 300 L560 420 L540 900 L300 900 Z"/>
          <path d="M600 300 L780 300 L780 640 L620 640 Z"/>
          <path d="M600 700 Q690 660 780 700 L780 1060 L600 1060 Z"/>
        </g>
        <g fill="#3b3b3b" font-family="Georgia, serif" font-size="34">
          <text x="320" y="960">FRONT · cut 2</text><text x="610" y="1110">SLEEVE · cut 2</text>
        </g>
        <path d="M300 1000 L520 1000" stroke="${trim}" stroke-width="6"/>`;
    case "hoop":
      return `<circle cx="540" cy="680" r="380" fill="url(#fab)" stroke="#b08a5a" stroke-width="36"/>
        <circle cx="540" cy="680" r="400" fill="none" stroke="#8c6b42" stroke-width="8"/>
        <rect x="510" y="250" width="60" height="70" rx="8" fill="#8c6b42"/>
        <g fill="none" stroke="${trim}" stroke-width="10" stroke-linecap="round">
          <path d="M540 480 Q600 560 540 640 Q480 560 540 480 Z"/>
          <path d="M540 640 Q640 660 700 760 Q600 760 540 640 Z"/>
          <path d="M540 640 Q440 660 380 760 Q480 760 540 640 Z"/>
          <path d="M540 640 L540 880"/>
        </g>
        <g fill="${trim}"><circle cx="540" cy="640" r="18"/><circle cx="460" cy="860" r="10"/><circle cx="620" cy="860" r="10"/></g>`;
  }
}

function hanger(view: number): string {
  if (view === 2) return "";
  // The brand hanger: hook formed by a needle-and-thread curve.
  return `<g fill="none" stroke="#6b5a47" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">
    <path d="M540 205 L540 160 Q540 120 575 120 Q610 120 610 150 Q610 175 585 182"/>
    <path d="M330 262 L540 205 L750 262"/>
  </g>`;
}

export async function renderArt(spec: ArtSpec): Promise<Buffer> {
  const r = rng(spec.seed);
  const view = spec.view ?? 0;
  const zoom = view === 1 ? 1.35 : 1; // detail shot
  const [b1, b2] = spec.backdrop;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></linearGradient>
      <radialGradient id="shadow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#000" stop-opacity="0.22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
      ${fabricDef("fab", spec.fabric, spec.base, spec.accent, spec.trim, r)}
    </defs>
    <rect width="100%" height="100%" fill="url(#bg)"/>
    <rect y="1080" width="100%" height="270" fill="#000" opacity="0.04"/>
    <ellipse cx="540" cy="1210" rx="360" ry="40" fill="url(#shadow)"/>
    <g transform="translate(540 ${view === 1 ? 560 : 675}) scale(${zoom}) translate(-540 -675)">
      ${spec.garment === "pattern" || spec.garment === "hoop" ? "" : hanger(view)}
      ${silhouette(spec.garment, spec.trim)}
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
}
