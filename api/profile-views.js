/**
 * Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.
 * Proprietary live profile views SVG serverless endpoint.
 * Unauthorized copying, reuse, hotlinking, modification, or redistribution is strictly prohibited.
 * See LICENSE and NOTICE.md for full terms.
 */

'use strict';

// Locked strictly to @Ph4n70mC0de to prevent unauthorized hotlinking.
const USERNAME = 'Ph4n70mC0de';
const KOMAREV_URL = `https://komarev.com/ghpvc/?username=${encodeURIComponent(USERNAME)}&style=flat`;
const CACHE_URL = `https://raw.githubusercontent.com/${USERNAME}/${USERNAME}/telemetry-assets/data/telemetry-cache.json`;
const LAST_RESORT_VIEWS = 4352;

const COPYRIGHT_COMMENT =
  '<!-- Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved. Unauthorized copying, modification, or reuse of this design is strictly prohibited. -->';

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function parseIntSafe(str) {
  if (str == null) return null;
  const cleaned = String(str).replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 10);
  return Number.isFinite(num) ? num : null;
}

function parseKomarevCount(svg) {
  const titleMatch = svg.match(/<title>([^<]+)<\/title>/i);
  if (titleMatch) {
    const parts = titleMatch[1].split(':');
    const count = parseIntSafe(parts[parts.length - 1]);
    if (count !== null && count > 0) return count;
  }
  const texts = [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').trim())
    .filter(Boolean);
  if (texts.length > 0) {
    const count = parseIntSafe(texts[texts.length - 1]);
    if (count !== null && count > 0) return count;
  }
  return null;
}

async function getLiveProfileViews() {
  try {
    const res = await fetch(KOMAREV_URL, {
      headers: {
        'User-Agent': 'Ph4n70mC0de-Live-Views/1.0',
        'Cache-Control': 'no-cache',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const svg = await res.text();
      const parsed = parseKomarevCount(svg);
      if (parsed !== null && parsed > 0) return parsed;
    }
  } catch {
    // Fall through to telemetry-assets cache
  }

  try {
    const res = await fetch(CACHE_URL, {
      headers: { 'User-Agent': 'Ph4n70mC0de-Live-Views/1.0' },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      const cached = parseIntSafe(data?.profileViews);
      if (cached !== null && cached > 0) return cached;
    }
  } catch {
    // Fall through to last-resort floor
  }

  return LAST_RESORT_VIEWS;
}

function renderProfileViewsSvg(views) {
  const viewsFormatted = fmtNum(views);
  return `<?xml version="1.0" encoding="UTF-8"?>
${COPYRIGHT_COMMENT}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 62" width="1200" height="62" role="img" aria-label="Profile Views &#x2014; ${escXml(viewsFormatted)}">
  <title>Profile Views — ${escXml(viewsFormatted)}</title>
  <metadata>
    <copyright>Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.</copyright>
    <author>Jonny Candes (@Ph4n70mC0de)</author>
    <license>Proprietary - All Rights Reserved. Unauthorized copying, reuse, modification, or redistribution is strictly prohibited. See LICENSE.</license>
  </metadata>
  <desc>Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved. Unauthorized copying, modification, or reuse of this design is strictly prohibited.</desc>
  <defs>
    <style>
      .pulse-top { stroke-dasharray: 120 1080; animation: flow 4.4s linear infinite; }
      .pulse-bot { stroke-dasharray: 95 1105; animation: flowRev 5.0s linear -1.5s infinite; }
      .chev-1 { animation: chevGlow 1.9s ease-in-out 0s infinite; }
      .chev-2 { animation: chevGlow 1.9s ease-in-out 0.22s infinite; }
      .chev-3 { animation: chevGlow 1.9s ease-in-out 0.44s infinite; }
      .dot-live { animation: blink 1.8s ease-in-out infinite; }
      .eye-ring { transform-box: fill-box; transform-origin: center; animation: ringPulse 2.8s ease-in-out infinite; }
      .sheen { animation: sheenX 5.8s ease-in-out infinite; }
      .eq-1 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.1s ease-in-out 0s infinite; }
      .eq-2 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.9s ease-in-out 0.2s infinite; }
      .eq-3 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.25s ease-in-out 0.4s infinite; }
      .eq-4 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.85s ease-in-out 0.15s infinite; }
      .eq-5 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.15s ease-in-out 0.35s infinite; }

      .hdr-label { font-family: 'Consolas', 'Courier New', monospace; font-size: 12.5px; font-weight: 700; letter-spacing: 2.5px; fill: #e9d5ff; }
      .count-num { font-family: 'Consolas', 'Courier New', monospace; font-size: 21px; font-weight: 800; letter-spacing: 1.6px; fill: #f5f3ff; }
      .count-tag { font-family: 'Consolas', 'Courier New', monospace; font-size: 10.5px; font-weight: 700; letter-spacing: 2px; fill: #38bdf8; }
      .hdr-tag { font-family: 'Consolas', 'Courier New', monospace; font-size: 10.5px; font-weight: 700; letter-spacing: 2px; fill: #38bdf8; }

      @keyframes flow { 0% { stroke-dashoffset: 1200; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
      @keyframes flowRev { 0% { stroke-dashoffset: 0; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 1200; opacity: 0; } }
      @keyframes chevGlow { 0%, 100% { opacity: 0.45; } 40% { opacity: 1; } }
      @keyframes blink { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
      @keyframes ringPulse { 0%, 100% { opacity: 0.65; transform: scale(0.94); } 50% { opacity: 1; transform: scale(1.06); } }
      @keyframes sheenX { 0%, 15% { transform: translateX(-110px); opacity: 0; } 35% { opacity: 0.65; } 68% { opacity: 0.45; } 84%, 100% { transform: translateX(340px); opacity: 0; } }
      @keyframes eqBounce { 0%, 100% { transform: scaleY(0.28); opacity: 0.55; } 50% { transform: scaleY(1); opacity: 1; } }
      @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
    </style>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#090314"/>
      <stop offset="50%" stop-color="#05020b"/>
      <stop offset="100%" stop-color="#0c031b"/>
    </linearGradient>
    <radialGradient id="ambL" cx="12%" cy="50%" r="42%">
      <stop offset="0%" stop-color="#6d28d9" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#05010a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="ambC" cx="50%" cy="50%" r="28%">
      <stop offset="0%" stop-color="#0891b2" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#05010a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="pillBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#190934"/>
      <stop offset="100%" stop-color="#081a2c"/>
    </linearGradient>
    <linearGradient id="pillBorder" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="50%" stop-color="#a855f7"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
    <linearGradient id="chevG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
    <linearGradient id="sheenGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0"/>
      <stop offset="50%" stop-color="#e0f2fe" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="railL" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0.75"/>
    </linearGradient>
    <linearGradient id="railR" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.75"/>
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0.1"/>
    </linearGradient>
    <pattern id="hex" width="28" height="48.5" patternUnits="userSpaceOnUse">
      <path d="M14 0 L28 8.1 L28 24.2 L14 32.3 L0 24.2 L0 8.1 Z M14 32.3 L14 48.5" fill="none" stroke="#8b5cf6" stroke-width="0.6" stroke-opacity="0.14"/>
    </pattern>
    <clipPath id="panelClip">
      <polygon points="18,2 1182,2 1198,18 1198,44 1182,60 18,60 2,44 2,18"/>
    </clipPath>
    <clipPath id="pillClip">
      <polygon points="485,10 715,10 725,20 725,42 715,52 485,52 475,42 475,20"/>
    </clipPath>
    <filter id="glowSm" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="2.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <g clip-path="url(#panelClip)">
    <rect width="1200" height="62" fill="url(#bg)"/>
    <rect width="1200" height="62" fill="url(#ambL)"/>
    <rect width="1200" height="62" fill="url(#ambC)"/>
    <rect width="1200" height="62" fill="url(#hex)"/>

    <polygon points="18,2 1182,2 1198,18 1198,44 1182,60 18,60 2,44 2,18" fill="none" stroke="#4c1d95" stroke-width="1.5" stroke-opacity="0.78"/>
    <path d="M 32 2 L 1168 2" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-top"/>
    <path d="M 32 60 L 1168 60" fill="none" stroke="#c084fc" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-bot"/>

    <!-- Glowing Left & Right Edge Bars -->
    <rect x="2" y="18" width="3.5" height="26" fill="#38bdf8" filter="url(#glowSm)"/>
    <rect x="1194.5" y="18" width="3.5" height="26" fill="#a855f7" filter="url(#glowSm)"/>

    <!-- Left Chevrons + Radar Eye Icon + Label -->
    <g fill="url(#chevG)">
      <polygon points="34,24 44,24 36,38 26,38" class="chev-1"/>
      <polygon points="50,24 60,24 52,38 42,38" class="chev-2"/>
      <polygon points="66,24 76,24 68,38 58,38" class="chev-3"/>
    </g>
    <g transform="translate(88, 17)" fill="none">
      <path d="M2 14 C6 6 12 4 16 4 C20 4 26 6 30 14 C26 22 20 24 16 24 C12 24 6 22 2 14 Z" stroke="#38bdf8" stroke-width="1.6" stroke-linejoin="round"/>
      <circle cx="16" cy="14" r="6" stroke="#a855f7" stroke-width="1.2" stroke-dasharray="3 2" class="eye-ring"/>
      <circle cx="16" cy="14" r="2.6" fill="#38bdf8" filter="url(#glowSm)"/>
    </g>
    <text x="132" y="35" class="hdr-label">TELEMETRY // PROFILE VIEWS</text>

    <!-- Connector Rails -->
    <rect x="424" y="30.2" width="44" height="1.6" fill="url(#railL)"/>
    <rect x="732" y="30.2" width="44" height="1.6" fill="url(#railR)"/>

    <!-- Center Chamfered Visor Pill -->
    <g clip-path="url(#pillClip)">
      <polygon points="485,10 715,10 725,20 725,42 715,52 485,52 475,42 475,20" fill="url(#pillBg)"/>
      <polygon points="435,10 495,10 475,52 415,52" fill="url(#sheenGrad)" class="sheen"/>
    </g>
    <polygon points="485,10 715,10 725,20 725,42 715,52 485,52 475,42 475,20" fill="none" stroke="url(#pillBorder)" stroke-width="1.5" filter="url(#glowSm)"/>
    <text x="582" y="38" text-anchor="end" class="count-num" filter="url(#glowSm)">${escXml(viewsFormatted)}</text>
    <line x1="596" y1="20" x2="596" y2="42" stroke="#6d28d9" stroke-width="1.2"/>
    <text x="610" y="35" class="count-tag">VIEWS</text>

    <!-- Right Status + Equalizer -->
    <circle cx="998" cy="31" r="3.2" fill="#38bdf8" filter="url(#glowSm)" class="dot-live"/>
    <text x="1010" y="35" class="hdr-tag">LIVE TRACKING</text>
    <g fill="#c084fc">
      <rect x="1136" y="25" width="3" height="12" rx="1" class="eq-1"/>
      <rect x="1142" y="25" width="3" height="12" rx="1" fill="#38bdf8" class="eq-2"/>
      <rect x="1148" y="25" width="3" height="12" rx="1" class="eq-3"/>
      <rect x="1154" y="25" width="3" height="12" rx="1" fill="#38bdf8" class="eq-4"/>
      <rect x="1160" y="25" width="3" height="12" rx="1" class="eq-5"/>
    </g>
  </g>
</svg>
`;
}

function setNoCacheSvgHeaders(res) {
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'max-age=0, no-cache, no-store, must-revalidate');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

module.exports = async function handler(req, res) {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'HEAD') {
    setNoCacheSvgHeaders(res);
    return res.status(200).end();
  }

  if (method !== 'GET') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method Not Allowed');
  }

  const views = await getLiveProfileViews();
  const svg = renderProfileViewsSvg(views);
  setNoCacheSvgHeaders(res);
  return res.status(200).send(svg);
};
