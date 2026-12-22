/**
 * Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.
 * Proprietary - All Rights Reserved. Unauthorized copying, reuse, modification, or redistribution is strictly prohibited. See LICENSE and NOTICE.md.
 * Zero-dependency shared telemetry fetcher & futuristic HUD SVG renderer.
 * Used by both Vercel serverless endpoints (api/*.js) and GitHub Actions backup (scripts/generate-telemetry.mjs).
 */

'use strict';

// Locked strictly to @Ph4n70mC0de to prevent unauthorized hotlinking.
const USERNAME = process.env.GITHUB_USERNAME || 'Ph4n70mC0de';
const TOKEN = process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN || '';
const TIMEOUT_MS = 10000;
const REMOTE_CACHE_URL = `https://raw.githubusercontent.com/${encodeURIComponent(USERNAME)}/${encodeURIComponent(USERNAME)}/telemetry-assets/data/telemetry-cache.json`;

const COPYRIGHT_COMMENT =
  '<!-- Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved. Unauthorized copying, modification, or reuse of this design is strictly prohibited. -->';

const DEFAULT_CACHE = {
  username: USERNAME,
  name: 'Jonny Candes',
  updatedAt: null,
  profileViews: 0,
  stats: {
    commits: 0,
    prs: 0,
    stars: 0,
    contributedTo: 0,
    issues: 0,
    repos: 0,
    followers: 0,
    rank: 'B',
    rankPercent: 55,
  },
  streak: {
    totalContributions: 0,
    totalRange: 'Feb 6, 2025 - Present',
    currentStreak: 0,
    currentRange: '',
    longestStreak: 0,
    longestRange: '',
  },
  languages: [],
  calendar: {
    yearTotal: 0,
    activeDays: 0,
    peakDay: { date: '', count: 0 },
    days: [],
  },
};

const LANG_PALETTE = [
  '#38bdf8',
  '#a855f7',
  '#818cf8',
  '#e879f9',
  '#34d399',
  '#22d3ee',
  '#fb7185',
  '#fbbf24',
];

const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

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
  const trimmed = String(str).trim();
  if (!trimmed) return null;
  const compact = trimmed.match(/^([\d,]+(?:\.\d+)?)\s*([kmb])$/i);
  if (compact) {
    const base = Number.parseFloat(compact[1].replace(/,/g, ''));
    const unit = compact[2].toLowerCase();
    const mult = unit === 'b' ? 1e9 : unit === 'm' ? 1e6 : 1e3;
    const val = Math.round(base * mult);
    return Number.isFinite(val) ? val : null;
  }
  const cleaned = trimmed.replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const num = Number.parseInt(cleaned, 10);
  return Number.isFinite(num) ? num : null;
}

function fmtDateShort(isoDate, includeYear = false) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const base = `${MONTHS_SHORT[m - 1]} ${d}`;
  return includeYear ? `${base}, ${y}` : base;
}

function stripTags(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSvgTexts(svg) {
  const out = [];
  for (const m of svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/gi)) {
    const t = stripTags(m[1]);
    if (t) out.push(t);
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchText(url, options = {}, retries = 1) {
  const headers = {
    'User-Agent': 'Ph4n70mC0de-Telemetry-Generator/1.0',
    ...(options.headers || {}),
  };
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        ...options,
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} for ${url}`);
        if ((res.status >= 500 || res.status === 429) && attempt < retries) {
          lastErr = err;
          await sleep(2000);
          continue;
        }
        throw err;
      }
      return res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await sleep(2000);
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

async function fetchJson(url, options = {}) {
  const txt = await fetchText(url, options);
  return JSON.parse(txt);
}

async function fetchProfileViews(userAgent = '') {
  const url = `https://komarev.com/ghpvc/?username=${encodeURIComponent(USERNAME)}&style=flat`;
  const headers = { 'Cache-Control': 'no-cache' };
  const cleanUa = String(userAgent || '').trim().slice(0, 200);
  if (cleanUa) headers['User-Agent'] = cleanUa;
  const svg = await fetchText(url, { headers }, 0);
  const titleMatch = svg.match(/<title>([^<]+)<\/title>/i);
  if (titleMatch) {
    const colonParts = titleMatch[1].split(':');
    const count = parseIntSafe(colonParts[colonParts.length - 1]);
    if (count !== null && count > 0) return count;
  }
  const texts = extractSvgTexts(svg);
  if (texts.length > 0) {
    const count = parseIntSafe(texts[texts.length - 1]);
    if (count !== null && count > 0) return count;
  }
  return null;
}

const GQL_LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

async function fetchGitHubGraphQL() {
  if (!TOKEN) return null;
  const query = `
    query($login: String!) {
      user(login: $login) {
        name
        createdAt
        followers { totalCount }
        repositories(ownerAffiliations: OWNER, isFork: false, first: 100) {
          totalCount
          nodes {
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node { name }
              }
            }
          }
        }
        allRepos: repositories(ownerAffiliations: OWNER, first: 1) {
          totalCount
        }
        repositoriesContributedTo(contributionTypes: [COMMIT, ISSUE, PULL_REQUEST, REPOSITORY]) {
          totalCount
        }
        pullRequests { totalCount }
        issues { totalCount }
        contributionsCollection {
          totalCommitContributions
          restrictedContributionsCount
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
      }
    }
  `;
  const json = await fetchJson('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });
  if (json.errors?.length) {
    throw new Error(`GraphQL error: ${json.errors[0].message}`);
  }
  const u = json.data?.user;
  if (!u) return null;
  const repoNodes = u.repositories?.nodes || [];
  const stars = repoNodes.reduce((s, r) => s + (r.stargazerCount || 0), 0);
  const langBytes = new Map();
  let totalBytes = 0;
  for (const repo of repoNodes) {
    for (const edge of repo.languages?.edges || []) {
      const name = edge?.node?.name;
      const size = Number(edge?.size || 0);
      if (name && size > 0) {
        langBytes.set(name, (langBytes.get(name) || 0) + size);
        totalBytes += size;
      }
    }
  }
  const languages = totalBytes > 0
    ? [...langBytes.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([name, size]) => ({ name, pct: Number(((size / totalBytes) * 100).toFixed(2)) }))
    : [];
  const cc = u.contributionsCollection || {};
  const days = [];
  for (const w of cc.contributionCalendar?.weeks || []) {
    for (const d of w.contributionDays || []) {
      days.push({
        date: d.date,
        count: Number(d.contributionCount || 0),
        level: GQL_LEVEL_MAP[d.contributionLevel] ?? 0,
      });
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));
  return {
    name: u.name || USERNAME,
    createdAt: u.createdAt || null,
    followers: u.followers?.totalCount ?? null,
    repos: Math.max(u.allRepos?.totalCount || 0, u.repositories?.totalCount || 0),
    stars,
    prs: u.pullRequests?.totalCount ?? null,
    issues: u.issues?.totalCount ?? null,
    contributedTo: u.repositoriesContributedTo?.totalCount ?? null,
    commits: (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0),
    calendarDays: days,
    yearTotal: cc.contributionCalendar?.totalContributions ?? null,
    languages,
  };
}

const REST_LANG_CACHE_TTL_MS = 5 * 60 * 1000;
let restLangCache = { username: '', expiresAt: 0, languages: null };

function clearLangCache() {
  restLangCache = { username: '', expiresAt: 0, languages: null };
}

async function aggregateRepoLanguageBytes(repos, headers) {
  const candidates = repos
    .filter((r) => !r.fork && r.languages_url && (r.size || 0) > 0)
    .sort((a, b) => String(b.pushed_at || '').localeCompare(String(a.pushed_at || '')))
    .slice(0, 20);
  if (candidates.length === 0) return [];
  const langResults = await Promise.allSettled(
    candidates.map((r) => fetchJson(r.languages_url, { headers })),
  );
  const langBytes = new Map();
  let totalBytes = 0;
  for (const res of langResults) {
    if (res.status !== 'fulfilled' || !res.value || typeof res.value !== 'object') continue;
    for (const [name, bytes] of Object.entries(res.value)) {
      const size = Number(bytes || 0);
      if (name && size > 0) {
        langBytes.set(name, (langBytes.get(name) || 0) + size);
        totalBytes += size;
      }
    }
  }
  if (totalBytes <= 0) return [];
  return [...langBytes.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, size]) => ({ name, pct: Number(((size / totalBytes) * 100).toFixed(2)) }));
}

async function fetchGitHubRestLanguages({ bypassCache = false } = {}) {
  const now = Date.now();
  if (
    !bypassCache &&
    restLangCache.username === USERNAME &&
    restLangCache.expiresAt > now &&
    Array.isArray(restLangCache.languages) &&
    restLangCache.languages.length > 0
  ) {
    return restLangCache.languages;
  }
  const headers = TOKEN ? { Authorization: `bearer ${TOKEN}` } : {};
  try {
    const repos = await fetchJson(
      `https://api.github.com/users/${encodeURIComponent(USERNAME)}/repos?per_page=100`,
      { headers },
    );
    if (!Array.isArray(repos)) return null;
    const languages = await aggregateRepoLanguageBytes(repos, headers);
    if (!languages.length) return null;
    restLangCache = {
      username: USERNAME,
      expiresAt: now + REST_LANG_CACHE_TTL_MS,
      languages,
    };
    return languages;
  } catch {
    return null;
  }
}

async function fetchGitHubRest({ includeLanguageBytes = false } = {}) {
  const headers = TOKEN ? { Authorization: `bearer ${TOKEN}` } : {};
  const user = await fetchJson(`https://api.github.com/users/${encodeURIComponent(USERNAME)}`, { headers });
  let stars = null;
  let languages = [];
  try {
    const repos = await fetchJson(
      `https://api.github.com/users/${encodeURIComponent(USERNAME)}/repos?per_page=100`,
      { headers },
    );
    if (Array.isArray(repos)) {
      stars = repos.reduce((s, r) => s + (r.stargazers_count || 0), 0);
      if (includeLanguageBytes) {
        languages = await aggregateRepoLanguageBytes(repos, headers);
      }
      if (languages.length === 0) {
        const langCounts = new Map();
        let totalTagged = 0;
        for (const r of repos) {
          if (!r.fork && r.language) {
            langCounts.set(r.language, (langCounts.get(r.language) || 0) + 1);
            totalTagged++;
          }
        }
        if (totalTagged > 0) {
          languages = [...langCounts.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 8)
            .map(([name, count]) => ({ name, pct: Number(((count / totalTagged) * 100).toFixed(2)) }));
        }
      }
    }
  } catch {
    // Non-fatal
  }
  return {
    name: user.name || USERNAME,
    createdAt: user.created_at || null,
    followers: typeof user.followers === 'number' ? user.followers : null,
    repos: typeof user.public_repos === 'number' ? user.public_repos : null,
    stars,
    languages,
  };
}

async function fetchPublicContributions() {
  const html = await fetchText(`https://github.com/users/${encodeURIComponent(USERNAME)}/contributions`);
  const cells = {};
  for (const m of html.matchAll(/<td\b[^>]*data-date="(\d{4}-\d{2}-\d{2})"[^>]*>/gi)) {
    const tag = m[0];
    const idM = tag.match(/\bid="([^"]+)"/i);
    const lvlM = tag.match(/\bdata-level="(\d)"/i);
    if (idM && lvlM) {
      cells[idM[1]] = {
        date: m[1],
        level: Number(lvlM[1]),
        count: 0,
      };
    }
  }
  for (const m of html.matchAll(/<tool-tip\b[^>]*for="([^"]+)"[^>]*>([^<]+)<\/tool-tip>/gi)) {
    const cell = cells[m[1]];
    if (cell) {
      const cntM = m[2].match(/([\d,]+)\s+contribution/i);
      cell.count = cntM ? parseIntSafe(cntM[1]) || 0 : 0;
    }
  }
  const days = Object.values(cells).sort((a, b) => a.date.localeCompare(b.date));
  if (days.length === 0) return null;
  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const summed = days.reduce((s, d) => s + d.count, 0);
  return {
    days,
    yearTotal: totalMatch ? parseIntSafe(totalMatch[1]) || summed : summed,
  };
}

function rankToPercent(rank) {
  const map = {
    'S+': 96,
    S: 92,
    'A++': 88,
    'A+': 82,
    A: 74,
    'A-': 70,
    'B+': 66,
    B: 58,
    'B-': 52,
    'C+': 44,
    C: 32,
    'C-': 24,
  };
  return map[String(rank || '').trim().toUpperCase()] ?? 55;
}

function computeFallbackRank(stats) {
  const score =
    Math.min(1, (stats.commits || 0) / 1000) * 35 +
    Math.min(1, (stats.prs || 0) / 250) * 25 +
    Math.min(1, (stats.stars || 0) / 100) * 20 +
    Math.min(1, (stats.followers || 0) / 50) * 12 +
    Math.min(1, (stats.issues || 0) / 50) * 8;
  const rank =
    score >= 90 ? 'S' :
    score >= 78 ? 'A+' :
    score >= 66 ? 'A' :
    score >= 54 ? 'B+' :
    score >= 42 ? 'B' :
    score >= 28 ? 'C+' : 'C';
  return { rank, rankPercent: Math.max(25, Math.min(96, Math.round(score))) };
}

function assertValidSvg(name, svg) {
  const trimmed = String(svg || '').trim();
  if (
    !trimmed.startsWith('<?xml') ||
    !trimmed.includes('<svg') ||
    !trimmed.endsWith('</svg>') ||
    /<script\b/i.test(trimmed) ||
    /<foreignObject\b/i.test(trimmed)
  ) {
    throw new Error(`SVG integrity check failed for ${name}`);
  }
  return svg;
}

async function fetchGitHubSearchTotals({ needIssues = true } = {}) {
  const baseHeaders = {
    Accept: 'application/vnd.github+json',
    ...(TOKEN ? { Authorization: `bearer ${TOKEN}` } : {}),
  };
  const fetchCount = async (url, extraHeaders = {}) => {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Ph4n70mC0de-Telemetry-Generator/1.0',
        ...baseHeaders,
        ...extraHeaders,
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return undefined;
    const json = await res.json();
    return typeof json?.total_count === 'number' ? json.total_count : undefined;
  };
  const [commitsRes, prsRes, issuesRes] = await Promise.allSettled([
    fetchCount(`https://api.github.com/search/commits?q=author:${encodeURIComponent(USERNAME)}&per_page=1`),
    fetchCount(`https://api.github.com/search/issues?q=author:${encodeURIComponent(USERNAME)}+type:pr&per_page=1`),
    needIssues
      ? fetchCount(`https://api.github.com/search/issues?q=author:${encodeURIComponent(USERNAME)}+type:issue&per_page=1`)
      : Promise.resolve(undefined),
  ]);
  const commits = commitsRes.status === 'fulfilled' ? commitsRes.value : undefined;
  const prs = prsRes.status === 'fulfilled' ? prsRes.value : undefined;
  const issues = issuesRes.status === 'fulfilled' ? issuesRes.value : undefined;
  if (commits === undefined && prs === undefined && issues === undefined) return null;
  return { commits, prs, issues };
}

async function fetchExtendedStats() {
  const url =
    `https://github-stats-extended.vercel.app/api?username=${encodeURIComponent(USERNAME)}` +
    '&show_icons=true&include_all_commits=true&count_private=true&cache_seconds=1800';
  const svg = await fetchText(url);
  const texts = extractSvgTexts(svg);
  const result = {};

  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (/^(S\+?|A(?:\+{1,2}|-)?|B[+-]?|C[+-]?)$/i.test(t) && !result.rank) {
      result.rank = t.toUpperCase();
    } else if (/total stars/i.test(t) && texts[i + 1]) {
      const v = parseIntSafe(texts[i + 1]);
      if (v !== null) result.stars = v;
    } else if (/total commits/i.test(t) && texts[i + 1]) {
      const v = parseIntSafe(texts[i + 1]);
      if (v !== null) result.commits = v;
    } else if (/total prs/i.test(t) && texts[i + 1]) {
      const v = parseIntSafe(texts[i + 1]);
      if (v !== null) result.prs = v;
    } else if (/total issues/i.test(t) && texts[i + 1]) {
      const v = parseIntSafe(texts[i + 1]);
      if (v !== null) result.issues = v;
    } else if (/contributed to/i.test(t) && texts[i + 1]) {
      const v = parseIntSafe(texts[i + 1]);
      if (v !== null) result.contributedTo = v;
    }
  }
  if (result.rank) result.rankPercent = rankToPercent(result.rank);
  return Object.keys(result).length ? result : null;
}

async function fetchTopLanguages() {
  const url =
    `https://github-stats-extended.vercel.app/api/top-langs/?username=${encodeURIComponent(USERNAME)}` +
    '&layout=compact&langs_count=8&cache_seconds=1800';
  const svg = await fetchText(url);
  const texts = extractSvgTexts(svg);
  const langs = [];
  for (const t of texts) {
    const m = t.match(/^(.+?)\s+(\d+(?:\.\d+)?)%$/);
    if (m) {
      langs.push({
        name: m[1].trim(),
        pct: Number.parseFloat(m[2]),
      });
    }
  }
  return langs.length ? langs.slice(0, 8) : null;
}

async function fetchStreakStats() {
  const url = `https://streak-stats.demolab.com?user=${encodeURIComponent(USERNAME)}`;
  const svg = await fetchText(url);
  const texts = extractSvgTexts(svg);
  const res = {};
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i];
    if (/^Total Contributions$/i.test(t)) {
      const val = parseIntSafe(texts[i - 1]);
      if (val !== null) res.totalContributions = val;
      if (texts[i + 1] && /\d{4}|Present/i.test(texts[i + 1])) {
        res.totalRange = texts[i + 1];
      }
    } else if (/^Current Streak$/i.test(t)) {
      const after = texts.slice(i + 1, i + 4);
      const dateStr = after.find((x) => /[A-Za-z]{3}\s+\d{1,2}/.test(x));
      const numStr = after.find((x) => /^[\d,]+$/.test(x));
      if (dateStr) res.currentRange = dateStr;
      if (numStr) res.currentStreak = parseIntSafe(numStr);
    } else if (/^Longest Streak$/i.test(t)) {
      const numBefore = parseIntSafe(texts[i - 1]);
      if (numBefore !== null) res.longestStreak = numBefore;
      if (texts[i + 1] && /[A-Za-z]{3}\s+\d{1,2}/.test(texts[i + 1])) {
        res.longestRange = texts[i + 1];
      }
    }
  }
  return Object.keys(res).length ? res : null;
}

function computeCalendarMetrics(days) {
  if (!Array.isArray(days) || days.length === 0) {
    return {
      yearTotal: 0,
      activeDays: 0,
      peakDay: { date: '', count: 0 },
      currentStreak: 0,
      currentRange: '',
      longestStreak: 0,
      longestRange: '',
    };
  }
  let yearTotal = 0;
  let activeDays = 0;
  let peakDay = { date: days[0].date, count: 0 };
  let longest = 0;
  let longestStart = '';
  let longestEnd = '';
  let run = 0;
  let runStart = '';

  for (const d of days) {
    const c = Number(d.count || 0);
    yearTotal += c;
    if (c > 0) {
      activeDays++;
      if (c > peakDay.count) peakDay = { date: d.date, count: c };
      if (run === 0) runStart = d.date;
      run++;
      if (run > longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = d.date;
      }
    } else {
      run = 0;
    }
  }

  let curr = 0;
  let currStart = '';
  let currEnd = '';
  let idx = days.length - 1;
  if (idx >= 0 && Number(days[idx].count || 0) === 0 && idx - 1 >= 0 && Number(days[idx - 1].count || 0) > 0) {
    idx -= 1;
  }
  if (idx >= 0 && Number(days[idx].count || 0) > 0) {
    currEnd = days[idx].date;
    while (idx >= 0 && Number(days[idx].count || 0) > 0) {
      currStart = days[idx].date;
      curr++;
      idx--;
    }
  }

  const fmtRange = (s, e) => {
    if (!s) return '';
    if (s === e) return fmtDateShort(s);
    return `${fmtDateShort(s)} - ${fmtDateShort(e)}`;
  };

  return {
    yearTotal,
    activeDays,
    peakDay,
    currentStreak: curr,
    currentRange: fmtRange(currStart, currEnd),
    longestStreak: longest,
    longestRange: fmtRange(longestStart, longestEnd),
  };
}

function buildMetadata(title) {
  return `  <title>${escXml(title)}</title>
  <metadata>
    <copyright>Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.</copyright>
    <author>Jonny Candes (@Ph4n70mC0de)</author>
    <license>Proprietary - All Rights Reserved. Unauthorized copying, reuse, modification, or redistribution is strictly prohibited. See LICENSE.</license>
  </metadata>
  <desc>Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved. Unauthorized copying, modification, or reuse of this design is strictly prohibited.</desc>`;
}

function renderProfileViewsSvg(data) {
  const viewsFormatted = fmtNum(data.profileViews);
  return `<?xml version="1.0" encoding="UTF-8"?>
${COPYRIGHT_COMMENT}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 62" width="1200" height="62" role="img" aria-label="Profile Views &#x2014; ${escXml(viewsFormatted)}">
${buildMetadata(`Profile Views — ${viewsFormatted}`)}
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
    <text x="582" y="38" text-anchor="end" class="count-num">${escXml(viewsFormatted)}</text>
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

function metricIcon(key, color) {
  switch (key) {
    case 'commits':
      return `<line x1="1" y1="7" x2="13" y2="7" stroke="${color}" stroke-width="1.5" stroke-linecap="round"/><circle cx="7" cy="7" r="3" fill="#090314" stroke="${color}" stroke-width="1.6"/>`;
    case 'prs':
      return `<circle cx="3.5" cy="3" r="1.8" fill="none" stroke="${color}" stroke-width="1.4"/><circle cx="3.5" cy="11" r="1.8" fill="none" stroke="${color}" stroke-width="1.4"/><circle cx="10.5" cy="11" r="1.8" fill="none" stroke="${color}" stroke-width="1.4"/><line x1="3.5" y1="4.8" x2="3.5" y2="9.2" stroke="${color}" stroke-width="1.4"/><path d="M5.3 3 H8.5 Q10.5 3 10.5 5 V9.2" fill="none" stroke="${color}" stroke-width="1.4"/>`;
    case 'stars':
      return `<polygon points="7,1 8.8,4.9 13,5.4 9.9,8.3 10.7,12.5 7,10.5 3.3,12.5 4.1,8.3 1,5.4 5.2,4.9" fill="none" stroke="${color}" stroke-width="1.4" stroke-linejoin="round"/>`;
    case 'repos':
      return `<polygon points="7,1.5 12.5,4.5 12.5,10 7,13 1.5,10 1.5,4.5" fill="none" stroke="${color}" stroke-width="1.35" stroke-linejoin="round"/><polyline points="1.5,4.5 7,7.5 12.5,4.5" fill="none" stroke="${color}" stroke-width="1.2"/><line x1="7" y1="7.5" x2="7" y2="13" stroke="${color}" stroke-width="1.2"/>`;
    case 'issues':
    default:
      return `<circle cx="7" cy="7" r="5.3" fill="none" stroke="${color}" stroke-width="1.4"/><circle cx="7" cy="7" r="1.5" fill="${color}"/>`;
  }
}

function renderStatsSvg(data) {
  const { stats, streak, languages } = data;
  const rankPct = Math.max(8, Math.min(100, Number(stats.rankPercent || rankToPercent(stats.rank))));
  const rankR = 48;
  const rankC = 2 * Math.PI * rankR;
  const rankDashOffset = (rankC * (1 - rankPct / 100)).toFixed(2);

  const metricRows = [
    { key: 'commits', label: 'Total Commits', value: fmtNum(stats.commits), color: '#38bdf8' },
    { key: 'prs', label: 'Pull Requests', value: fmtNum(stats.prs), color: '#a855f7' },
    { key: 'stars', label: 'Total Stars Earned', value: fmtNum(stats.stars), color: '#fbbf24' },
    { key: 'repos', label: 'Contributed Repos', value: fmtNum(stats.contributedTo), color: '#34d399' },
    { key: 'issues', label: 'Total Issues', value: fmtNum(stats.issues), color: '#c084fc' },
  ];

  const rowsXml = metricRows
    .map((r, i) => {
      const y = 114 + i * 29;
      const bgOp = i % 2 === 0 ? '0.62' : '0.42';
      return `      <rect x="54" y="${y}" width="342" height="23" rx="4" fill="#130726" fill-opacity="${bgOp}" stroke="#4c1d95" stroke-width="0.8"/>
      <g transform="translate(64, ${y + 4.5})">${metricIcon(r.key, r.color)}</g>
      <text x="88" y="${y + 15.5}" class="m-label">${escXml(r.label)}</text>
      <text x="384" y="${y + 16}" text-anchor="end" class="m-val" fill="${r.color}">${escXml(r.value)}</text>`;
    })
    .join('\n');

  const safeLangs = (languages.length ? languages : [{ name: 'TypeScript', pct: 100 }]).slice(0, 8);
  const langSum = safeLangs.reduce((s, l) => s + Number(l.pct || 0), 0) || 100;
  const barX = 58;
  const barW = 1084;
  const minSeg = 2;
  const rawW = safeLangs.map((l) => (Number(l.pct || 0) / langSum) * barW);
  const segW = rawW.slice();
  const clamped = new Array(safeLangs.length).fill(false);
  let remainingW = barW;
  for (let pass = 0; pass < safeLangs.length; pass++) {
    let unclampedSum = 0;
    for (let i = 0; i < safeLangs.length; i++) {
      if (!clamped[i]) unclampedSum += rawW[i];
    }
    if (unclampedSum <= 0) break;
    let newlyClamped = false;
    for (let i = 0; i < safeLangs.length; i++) {
      if (clamped[i]) continue;
      const w = (rawW[i] / unclampedSum) * remainingW;
      if (w < minSeg) {
        segW[i] = minSeg;
        clamped[i] = true;
        remainingW -= minSeg;
        newlyClamped = true;
      } else {
        segW[i] = w;
      }
    }
    if (!newlyClamped) break;
  }
  let curX = barX;
  const barSegs = safeLangs
    .map((l, i) => {
      const w = i === safeLangs.length - 1 ? Math.max(minSeg, barX + barW - curX) : segW[i];
      const color = LANG_PALETTE[i % LANG_PALETTE.length];
      const seg = `<rect x="${curX.toFixed(1)}" y="326" width="${w.toFixed(1)}" height="14" fill="${color}"/>`;
      curX += w;
      return seg;
    })
    .join('\n        ');

  const legendXml = safeLangs
    .map((l, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const lx = 58 + col * 276;
      const ly = 366 + row * 28;
      const color = LANG_PALETTE[i % LANG_PALETTE.length];
      return `      <circle cx="${lx + 6}" cy="${ly - 4}" r="4.2" fill="${color}" filter="url(#glowSm)"/>
      <text x="${lx + 18}" y="${ly}" class="lang-name">${escXml(l.name)}</text>
      <text x="${lx + 252}" y="${ly}" text-anchor="end" class="lang-pct" fill="${color}">${Number(l.pct).toFixed(2)}%</text>`;
    })
    .join('\n');

  const langCountLabel = `${safeLangs.length} ${safeLangs.length === 1 ? 'LANGUAGE' : 'LANGUAGES'}`;

  return `<?xml version="1.0" encoding="UTF-8"?>
${COPYRIGHT_COMMENT}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 440" width="1200" height="440" role="img" aria-label="03 // GitHub Stats and Telemetry">
${buildMetadata('03 // GitHub Stats & Telemetry')}
  <defs>
    <style>
      .pulse-top { stroke-dasharray: 110 990; animation: flow 4.5s linear infinite; }
      .pulse-bot { stroke-dasharray: 90 1010; animation: flowRev 5.1s linear -1.6s infinite; }
      .chev-1 { animation: chevGlow 1.9s ease-in-out 0s infinite; }
      .chev-2 { animation: chevGlow 1.9s ease-in-out 0.22s infinite; }
      .chev-3 { animation: chevGlow 1.9s ease-in-out 0.44s infinite; }
      .dot-live { animation: blink 1.8s ease-in-out infinite; }
      .spin-cw { transform-origin: 492px 176px; animation: rotCW 18s linear infinite; }
      .spin-ccw { transform-origin: 492px 176px; animation: rotCCW 12s linear infinite; }
      .streak-glow { animation: pulseOpacity 2.6s ease-in-out infinite; }
      .bar-sweep { animation: sweepX 4.2s linear infinite; }
      .eq-1 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.1s ease-in-out 0s infinite; }
      .eq-2 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.9s ease-in-out 0.2s infinite; }
      .eq-3 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.25s ease-in-out 0.4s infinite; }
      .eq-4 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.85s ease-in-out 0.15s infinite; }
      .eq-5 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.15s ease-in-out 0.35s infinite; }

      .hdr-label { font-family: 'Consolas', 'Courier New', monospace; font-size: 13px; font-weight: 700; letter-spacing: 2.8px; fill: #e9d5ff; }
      .hdr-tag { font-family: 'Consolas', 'Courier New', monospace; font-size: 11px; font-weight: 700; letter-spacing: 2px; fill: #38bdf8; }
      .sub-hdr { font-family: 'Consolas', 'Courier New', monospace; font-size: 10.5px; font-weight: 700; letter-spacing: 2px; fill: #c4b5fd; }
      .sub-tag { font-family: 'Consolas', 'Courier New', monospace; font-size: 10px; font-weight: 700; letter-spacing: 1.6px; fill: #38bdf8; }
      .m-label { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; font-size: 12.5px; font-weight: 500; fill: #d8d4e8; }
      .m-val { font-family: 'Consolas', 'Courier New', monospace; font-size: 13px; font-weight: 700; }
      .rank-letter { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; font-size: 32px; font-weight: 800; fill: #f5f3ff; }
      .rank-sub { font-family: 'Consolas', 'Courier New', monospace; font-size: 9.5px; font-weight: 700; letter-spacing: 1.8px; fill: #38bdf8; }
      .sk-num { font-family: 'Consolas', 'Courier New', monospace; font-size: 26px; font-weight: 800; fill: #f5f3ff; }
      .sk-num-lg { font-family: 'Consolas', 'Courier New', monospace; font-size: 28px; font-weight: 800; fill: #38bdf8; }
      .sk-lbl { font-family: 'Consolas', 'Courier New', monospace; font-size: 10px; font-weight: 700; letter-spacing: 1.4px; fill: #c4b5fd; }
      .sk-date { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; font-size: 11px; fill: #9ca3af; }
      .lang-name { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; font-size: 13px; font-weight: 600; fill: #ede9fe; }
      .lang-pct { font-family: 'Consolas', 'Courier New', monospace; font-size: 12px; font-weight: 700; }

      @keyframes flow { 0% { stroke-dashoffset: 1100; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
      @keyframes flowRev { 0% { stroke-dashoffset: 0; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 1100; opacity: 0; } }
      @keyframes chevGlow { 0%, 100% { opacity: 0.45; } 40% { opacity: 1; } }
      @keyframes blink { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
      @keyframes rotCW { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      @keyframes rotCCW { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
      @keyframes pulseOpacity { 0%, 100% { opacity: 0.72; } 50% { opacity: 1; } }
      @keyframes sweepX { 0% { transform: translateX(-180px); opacity: 0; } 18% { opacity: 0.9; } 82% { opacity: 0.85; } 100% { transform: translateX(1180px); opacity: 0; } }
      @keyframes eqBounce { 0%, 100% { transform: scaleY(0.28); opacity: 0.55; } 50% { transform: scaleY(1); opacity: 1; } }
      @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
    </style>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#090314"/>
      <stop offset="50%" stop-color="#05020b"/>
      <stop offset="100%" stop-color="#0c031b"/>
    </linearGradient>
    <radialGradient id="ambientTL" cx="15%" cy="18%" r="52%">
      <stop offset="0%" stop-color="#6d28d9" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#05010a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="ambientBR" cx="90%" cy="88%" r="48%">
      <stop offset="0%" stop-color="#0891b2" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#05010a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.85"/>
      <stop offset="45%" stop-color="#a855f7" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="cardBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#140827" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#090314" stop-opacity="0.84"/>
    </linearGradient>
    <linearGradient id="chevG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
    <linearGradient id="rankArc" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="60%" stop-color="#a855f7"/>
      <stop offset="100%" stop-color="#e879f9"/>
    </linearGradient>
    <linearGradient id="energyPulse" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="50%" stop-color="#e0f2fe" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <pattern id="hex" width="28" height="48.5" patternUnits="userSpaceOnUse">
      <path d="M14 0 L28 8.1 L28 24.2 L14 32.3 L0 24.2 L0 8.1 Z M14 32.3 L14 48.5" fill="none" stroke="#8b5cf6" stroke-width="0.6" stroke-opacity="0.14"/>
    </pattern>
    <clipPath id="panelClip">
      <polygon points="22,0 1178,0 1200,22 1200,418 1178,440 22,440 0,418 0,22"/>
    </clipPath>
    <clipPath id="langBarClip">
      <rect x="58" y="326" width="1084" height="14" rx="7"/>
    </clipPath>
    <filter id="glowSm" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="2.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <g clip-path="url(#panelClip)">
    <rect width="1200" height="440" fill="url(#bg)"/>
    <rect width="1200" height="440" fill="url(#ambientTL)"/>
    <rect width="1200" height="440" fill="url(#ambientBR)"/>
    <rect width="1200" height="440" fill="url(#hex)"/>

    <polygon points="22,1 1178,1 1199,22 1199,418 1178,439 22,439 1,418 1,22" fill="none" stroke="#4c1d95" stroke-width="1.5" stroke-opacity="0.72"/>
    <path d="M 36 1 L 1164 1" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-top"/>
    <path d="M 36 439 L 1164 439" fill="none" stroke="#c084fc" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-bot"/>

    <g fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-opacity="0.7">
      <polyline points="14,34 14,14 34,14"/>
      <polyline points="1166,14 1186,14 1186,34"/>
      <polyline points="14,406 14,426 34,426"/>
      <polyline points="1166,426 1186,426 1186,406"/>
    </g>

    <!-- Header -->
    <g fill="url(#chevG)">
      <polygon points="44,24 54,24 46,36 36,36" class="chev-1"/>
      <polygon points="60,24 70,24 62,36 52,36" class="chev-2"/>
      <polygon points="76,24 86,24 78,36 68,36" class="chev-3"/>
    </g>
    <text x="98" y="34" class="hdr-label">03 // GITHUB STATS &amp; TELEMETRY</text>
    <circle cx="1056" cy="30" r="3" fill="#38bdf8" filter="url(#glowSm)" class="dot-live"/>
    <text x="1066" y="34" class="hdr-tag">LIVE</text>
    <g fill="#c084fc">
      <rect x="1136" y="23" width="3" height="12" rx="1" class="eq-1"/>
      <rect x="1142" y="23" width="3" height="12" rx="1" fill="#38bdf8" class="eq-2"/>
      <rect x="1148" y="23" width="3" height="12" rx="1" class="eq-3"/>
      <rect x="1154" y="23" width="3" height="12" rx="1" fill="#38bdf8" class="eq-4"/>
      <rect x="1160" y="23" width="3" height="12" rx="1" class="eq-5"/>
    </g>
    <rect x="36" y="48" width="1128" height="1.6" fill="url(#lineGrad)"/>

    <!-- TOP-LEFT: Core Metrics Sub-Panel -->
    <polygon points="48,66 576,66 588,78 588,258 576,270 48,270 36,258 36,78" fill="url(#cardBg)" stroke="#6d28d9" stroke-width="1.2" stroke-opacity="0.82"/>
    <rect x="36" y="84" width="3" height="168" fill="#38bdf8" filter="url(#glowSm)"/>
    <text x="56" y="92" class="sub-hdr">CORE METRICS // @${escXml(USERNAME.toUpperCase())}</text>
    <rect x="54" y="101" width="516" height="1" fill="#6d28d9" opacity="0.5"/>

    <!-- 5 Telemetry Rows -->
    <g>
${rowsXml}
    </g>

    <!-- Divider to Rank Reactor -->
    <line x1="414" y1="116" x2="414" y2="254" stroke="#4c1d95" stroke-width="1" stroke-opacity="0.7"/>

    <!-- Cyber Rank Reactor -->
    <circle cx="492" cy="176" r="54" fill="none" stroke="#38bdf8" stroke-width="1.2" stroke-dasharray="10 8" stroke-opacity="0.65" class="spin-cw"/>
    <circle cx="492" cy="176" r="41" fill="none" stroke="#a855f7" stroke-width="1" stroke-dasharray="6 6" stroke-opacity="0.55" class="spin-ccw"/>
    <circle cx="492" cy="176" r="48" fill="#0d051f" stroke="#2e1065" stroke-width="5"/>
    <circle cx="492" cy="176" r="48" fill="none" stroke="url(#rankArc)" stroke-width="5" stroke-linecap="round"
      stroke-dasharray="${rankC.toFixed(2)}" stroke-dashoffset="${rankDashOffset}"
      transform="rotate(-90 492 176)" filter="url(#glowSm)"/>
    <text x="492" y="187" text-anchor="middle" class="rank-letter">${escXml(stats.rank || 'B')}</text>
    <text x="492" y="250" text-anchor="middle" class="rank-sub">RANK TIER</text>

    <!-- TOP-RIGHT: Streak Reactor Sub-Panel -->
    <polygon points="624,66 1152,66 1164,78 1164,258 1152,270 624,270 612,258 612,78" fill="url(#cardBg)" stroke="#6d28d9" stroke-width="1.2" stroke-opacity="0.82"/>
    <rect x="612" y="84" width="3" height="168" fill="#a855f7" filter="url(#glowSm)"/>
    <text x="632" y="92" class="sub-hdr">STREAK REACTOR // CONTINUITY</text>
    <rect x="630" y="101" width="516" height="1" fill="#6d28d9" opacity="0.5"/>

    <!-- Column 1: Total Contributions -->
    <text x="704" y="170" text-anchor="middle" class="sk-num">${escXml(fmtNum(streak.totalContributions))}</text>
    <text x="704" y="196" text-anchor="middle" class="sk-lbl">TOTAL CONTRIBS</text>
    <text x="704" y="218" text-anchor="middle" class="sk-date">${escXml(streak.totalRange || 'All Time')}</text>

    <line x1="796" y1="118" x2="796" y2="252" stroke="#4c1d95" stroke-width="1" stroke-opacity="0.72"/>

    <!-- Column 2: Current Streak Plasma Ring -->
    <circle cx="888" cy="168" r="46" fill="#0d051f" stroke="#2e1065" stroke-width="4.5"/>
    <circle cx="888" cy="168" r="46" fill="none" stroke="url(#rankArc)" stroke-width="4.5" stroke-linecap="round"
      stroke-dasharray="230 60" transform="rotate(-62 888 168)"${Number(streak.currentStreak || 0) > 0 ? ' filter="url(#glowSm)" class="streak-glow"' : ' stroke-opacity="0.25"'}/>
    <!-- Flame Vector Icon -->
    <g transform="translate(876, 110)">
      <circle cx="12" cy="12" r="11" fill="#090314"/>
      <path d="M12 2 C14.8 6.5 18.5 8.8 18.5 13.5 C18.5 17.5 15.6 20.5 12 20.5 C8.4 20.5 5.5 17.5 5.5 13.5 C5.5 11.2 6.8 9.2 8.2 7.8 C8 9.6 8.9 10.6 9.8 10.6 C9.6 7.5 10.5 4.8 12 2 Z" fill="#38bdf8" filter="url(#glowSm)"/>
      <path d="M12 10.2 C13.5 12.2 14.8 13.5 14.8 15.5 C14.8 17.2 13.6 18.4 12 18.4 C10.4 18.4 9.2 17.2 9.2 15.5 C9.2 13.8 10.5 12.4 12 10.2 Z" fill="#e0f2fe"/>
    </g>
    <text x="888" y="179" text-anchor="middle" class="sk-num-lg">${escXml(fmtNum(streak.currentStreak))}</text>
    <text x="888" y="236" text-anchor="middle" class="sk-lbl" fill="#38bdf8">CURRENT STREAK</text>
    <text x="888" y="253" text-anchor="middle" class="sk-date">${escXml(streak.currentRange || 'Today')}</text>

    <line x1="980" y1="118" x2="980" y2="252" stroke="#4c1d95" stroke-width="1" stroke-opacity="0.72"/>

    <!-- Column 3: Longest Streak -->
    <text x="1072" y="170" text-anchor="middle" class="sk-num">${escXml(fmtNum(streak.longestStreak))}</text>
    <text x="1072" y="196" text-anchor="middle" class="sk-lbl">LONGEST STREAK</text>
    <text x="1072" y="218" text-anchor="middle" class="sk-date">${escXml(streak.longestRange || 'Peak Run')}</text>

    <!-- BOTTOM: Language Arsenal Sub-Panel -->
    <polygon points="48,288 1152,288 1164,300 1164,400 1152,412 48,412 36,400 36,300" fill="url(#cardBg)" stroke="#6d28d9" stroke-width="1.2" stroke-opacity="0.82"/>
    <rect x="36" y="304" width="3" height="92" fill="#38bdf8" filter="url(#glowSm)"/>
    <text x="58" y="314" class="sub-hdr">LANGUAGE ARSENAL // CODEBASE DISTRIBUTION</text>
    <text x="1142" y="314" text-anchor="end" class="sub-tag">${escXml(langCountLabel)}</text>

    <!-- Segmented Neon Bar + Animated Sweep -->
    <rect x="58" y="326" width="1084" height="14" rx="7" fill="#130827" stroke="#4c1d95" stroke-width="0.9"/>
    <g clip-path="url(#langBarClip)">
      ${barSegs}
      <rect x="58" y="326" width="160" height="14" fill="url(#energyPulse)" class="bar-sweep"/>
    </g>

    <!-- 4x2 Language Legend -->
    <g>
${legendXml}
    </g>
  </g>
</svg>
`;
}

function evaluateTrophy(value, tiers) {
  const numVal = Number(value || 0);
  if (numVal <= 0) {
    return { rank: '—', title: 'UNRANKED', progress: 0 };
  }
  let active = tiers[0];
  let nextThreshold = tiers[1]?.min ?? tiers[0].min;
  for (let i = 0; i < tiers.length; i++) {
    if (numVal >= tiers[i].min) {
      active = tiers[i];
      nextThreshold = tiers[i + 1]?.min ?? active.min;
    }
  }
  let progress = 100;
  if (nextThreshold > active.min) {
    progress = Math.max(0, Math.min(100, Math.round(((numVal - active.min) / (nextThreshold - active.min)) * 100)));
  }
  return { rank: active.rank, title: active.title, progress };
}

function tierColor(rank) {
  if (/^S/.test(rank)) return '#38bdf8';
  if (/^A/.test(rank)) return '#a855f7';
  if (/^B/.test(rank)) return '#c084fc';
  if (/^C/.test(rank)) return '#34d399';
  return '#818cf8';
}

function trophyIcon(key, color) {
  switch (key) {
    case 'prs':
      return `<circle cx="-7" cy="-7" r="2.6" fill="none" stroke="${color}" stroke-width="1.8"/><circle cx="-7" cy="7" r="2.6" fill="none" stroke="${color}" stroke-width="1.8"/><circle cx="7" cy="7" r="2.6" fill="none" stroke="${color}" stroke-width="1.8"/><line x1="-7" y1="-4.4" x2="-7" y2="4.4" stroke="${color}" stroke-width="1.8"/><path d="M-4.4 -7 H3 Q7 -7 7 -3 V4.4" fill="none" stroke="${color}" stroke-width="1.8"/>`;
    case 'commits':
      return `<line x1="-11" y1="0" x2="11" y2="0" stroke="${color}" stroke-width="1.9" stroke-linecap="round"/><circle cx="0" cy="0" r="5" fill="#0b0419" stroke="${color}" stroke-width="2"/>`;
    case 'repos':
      return `<polygon points="0,-10 9.5,-5 9.5,5 0,10 -9.5,5 -9.5,-5" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/><polyline points="-9.5,-5 0,0 9.5,-5" fill="none" stroke="${color}" stroke-width="1.5"/><line x1="0" y1="0" x2="0" y2="10" stroke="${color}" stroke-width="1.5"/>`;
    case 'contribs':
      return `<polyline points="-11,2 -6,2 -3,-8 2,9 5,-2 11,-2" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    case 'followers':
      return `<circle cx="0" cy="-6" r="3" fill="none" stroke="${color}" stroke-width="1.7"/><circle cx="-7" cy="6" r="2.6" fill="none" stroke="${color}" stroke-width="1.7"/><circle cx="7" cy="6" r="2.6" fill="none" stroke="${color}" stroke-width="1.7"/><line x1="-1.5" y1="-3.3" x2="-5.5" y2="3.7" stroke="${color}" stroke-width="1.4"/><line x1="1.5" y1="-3.3" x2="5.5" y2="3.7" stroke="${color}" stroke-width="1.4"/><line x1="-4.4" y1="6" x2="4.4" y2="6" stroke="${color}" stroke-width="1.4"/>`;
    case 'stars':
    default:
      return `<polygon points="0,-10.5 3.1,-3.8 10.4,-3 4.9,2.1 6.4,9.3 0,5.6 -6.4,9.3 -4.9,2.1 -10.4,-3 -3.1,-3.8" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>`;
  }
}

function renderTrophiesSvg(data) {
  const { stats, streak } = data;
  const totalContribs = Math.max(streak.totalContributions || 0, data.calendar.yearTotal || 0);
  const fmtUnit = (n, singular, plural) => `${fmtNum(n)} ${Number(n || 0) === 1 ? singular : plural}`;
  const repoCount = Number(stats.repos || 0);

  const defs = [
    {
      code: '01',
      key: 'prs',
      label: 'PULL REQUESTS',
      metric: fmtUnit(stats.prs, 'PR', 'PRs'),
      value: stats.prs || 0,
      tiers: [
        { min: 0, rank: 'C', title: 'FIRST PR' },
        { min: 10, rank: 'B', title: 'PR BUILDER' },
        { min: 50, rank: 'A', title: 'PR MERGER' },
        { min: 100, rank: 'A+', title: 'PR VETERAN' },
        { min: 200, rank: 'S', title: 'SUPER PULLER' },
        { min: 500, rank: 'SS', title: 'ELITE PULLER' },
        { min: 1000, rank: 'SSS', title: 'APEX PULLER' },
      ],
    },
    {
      code: '02',
      key: 'commits',
      label: 'COMMITS',
      metric: fmtUnit(stats.commits, 'COMMIT', 'COMMITS'),
      value: stats.commits || 0,
      tiers: [
        { min: 0, rank: 'C', title: 'FIRST COMMIT' },
        { min: 100, rank: 'B', title: 'CODER' },
        { min: 500, rank: 'A', title: 'ULTRA COMMITTER' },
        { min: 1000, rank: 'A+', title: 'HYPER COMMITTER' },
        { min: 2000, rank: 'S', title: 'MASTER COMMITTER' },
        { min: 4000, rank: 'SS', title: 'GOD COMMITTER' },
        { min: 8000, rank: 'SSS', title: 'APEX COMMITTER' },
      ],
    },
    {
      code: '03',
      key: 'repos',
      label: 'REPOSITORIES',
      metric: fmtUnit(repoCount, 'REPO', 'REPOS'),
      value: repoCount,
      tiers: [
        { min: 0, rank: 'C', title: 'INIT REPO' },
        { min: 5, rank: 'B', title: 'REPO CREATOR' },
        { min: 15, rank: 'A', title: 'REPO ARCHITECT' },
        { min: 30, rank: 'A+', title: 'REPO MASTER' },
        { min: 50, rank: 'S', title: 'SYSTEM FORGER' },
        { min: 100, rank: 'SS', title: 'ARCHIVE TITAN' },
      ],
    },
    {
      code: '04',
      key: 'contribs',
      label: 'CONTRIBUTIONS',
      metric: `${fmtNum(totalContribs)} TOTAL`,
      value: totalContribs,
      tiers: [
        { min: 0, rank: 'C', title: 'NEW SIGNAL' },
        { min: 200, rank: 'B', title: 'STEADY PULSE' },
        { min: 500, rank: 'A', title: 'ACTIVE BUILDER' },
        { min: 1000, rank: 'A+', title: 'CORE ENGINE' },
        { min: 2000, rank: 'S', title: 'OVERDRIVE' },
        { min: 5000, rank: 'SS', title: 'SINGULARITY' },
      ],
    },
    {
      code: '05',
      key: 'followers',
      label: 'FOLLOWERS',
      metric: fmtUnit(stats.followers, 'NODE', 'NODES'),
      value: stats.followers || 0,
      tiers: [
        { min: 0, rank: 'C', title: 'FIRST NODE' },
        { min: 10, rank: 'B', title: 'NETWORK NODE' },
        { min: 25, rank: 'A', title: 'SIGNAL HUB' },
        { min: 50, rank: 'A+', title: 'COMMUNITY LINK' },
        { min: 100, rank: 'S', title: 'CORE BEACON' },
        { min: 500, rank: 'SS', title: 'NEXUS PRIME' },
      ],
    },
    {
      code: '06',
      key: 'stars',
      label: 'STARS',
      metric: fmtUnit(stats.stars, 'STAR', 'STARS'),
      value: stats.stars || 0,
      tiers: [
        { min: 0, rank: 'C', title: 'FIRST STAR' },
        { min: 10, rank: 'B', title: 'RISING STAR' },
        { min: 50, rank: 'A', title: 'STAR MAKER' },
        { min: 100, rank: 'A+', title: 'HIGH STAR' },
        { min: 500, rank: 'S', title: 'SUPERNOVA' },
        { min: 1000, rank: 'SS', title: 'GALAXY CORE' },
      ],
    },
  ];

  const podW = 174;
  const podH = 178;
  const gap = 16.8;
  const ringR = 26;
  const ringC = 2 * Math.PI * ringR;

  const podsXml = defs
    .map((d, idx) => {
      const x = (36 + idx * (podW + gap)).toFixed(1);
      const t = evaluateTrophy(d.value, d.tiers);
      const accent = tierColor(t.rank);
      const dashOff = (ringC * (1 - t.progress / 100)).toFixed(2);
      const barFillW = t.progress > 0 ? Math.max(4, Math.round((t.progress / 100) * 138)) : 0;
      const delay = (idx * 0.45).toFixed(2);
      const progressArcXml = t.progress > 0
        ? `\n      <circle cx="87" cy="60" r="${ringR}" fill="none" stroke="${accent}" stroke-width="3.6" stroke-linecap="round"\n        stroke-dasharray="${ringC.toFixed(2)}" stroke-dashoffset="${dashOff}" transform="rotate(-90 87 60)" filter="url(#glowSm)"/>`
        : '';
      const barFillXml = barFillW > 0
        ? `\n      <rect x="18" y="162" width="${barFillW}" height="4" rx="2" fill="${accent}" filter="url(#glowSm)"/>`
        : '';

      return `    <!-- Pod ${d.code}: ${d.label} -->
    <g transform="translate(${x}, 74)">
      <polygon points="10,0 ${podW - 10},0 ${podW},10 ${podW},${podH - 10} ${podW - 10},${podH} 10,${podH} 0,${podH - 10} 0,10" fill="url(#podBg)" stroke="${accent}" stroke-width="1.15" stroke-opacity="0.62"/>
      <rect x="26" y="0" width="${podW - 52}" height="2.4" rx="1" fill="${accent}" filter="url(#glowSm)"/>
      <text x="14" y="20" class="pod-idx">${d.code}</text>
      <circle cx="${podW - 16}" cy="16" r="2.6" fill="${accent}" filter="url(#glowSm)" style="animation: blink 2.6s ease-in-out ${delay}s infinite;"/>

      <!-- Progress Ring + Vector Icon -->
      <circle cx="87" cy="60" r="${ringR}" fill="#0a0317" stroke="#2e1065" stroke-width="3.6"/>${progressArcXml}
      <g transform="translate(87, 60)">${trophyIcon(d.key, accent)}</g>

      <!-- Rank Pill -->
      <rect x="65" y="82" width="44" height="17" rx="8.5" fill="#0d0520" stroke="${accent}" stroke-width="1.15"/>
      <text x="87" y="94" text-anchor="middle" class="pod-rank" fill="${accent}">${escXml(t.rank)}</text>

      <text x="87" y="118" text-anchor="middle" class="pod-cat">${escXml(d.label)}</text>
      <text x="87" y="135" text-anchor="middle" class="pod-title">${escXml(t.title)}</text>
      <text x="87" y="152" text-anchor="middle" class="pod-metric" fill="${accent}">${escXml(d.metric)}</text>

      <!-- Mini Tier Progress Bar -->
      <rect x="18" y="162" width="138" height="4" rx="2" fill="#1a0b33"/>${barFillXml}
    </g>`;
    })
    .join('\n\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
${COPYRIGHT_COMMENT}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 280" width="1200" height="280" role="img" aria-label="04 // GitHub Trophies">
${buildMetadata('04 // GitHub Trophies')}
  <defs>
    <style>
      .pulse-top { stroke-dasharray: 110 990; animation: flow 4.6s linear -0.8s infinite; }
      .pulse-bot { stroke-dasharray: 90 1010; animation: flowRev 5.2s linear -2s infinite; }
      .chev-1 { animation: chevGlow 1.9s ease-in-out 0s infinite; }
      .chev-2 { animation: chevGlow 1.9s ease-in-out 0.22s infinite; }
      .chev-3 { animation: chevGlow 1.9s ease-in-out 0.44s infinite; }
      .dot-live { animation: blink 1.8s ease-in-out infinite; }
      .sheen { animation: sheenX 7.2s ease-in-out infinite; }
      .eq-1 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.1s ease-in-out 0.1s infinite; }
      .eq-2 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.9s ease-in-out 0.3s infinite; }
      .eq-3 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.25s ease-in-out 0s infinite; }
      .eq-4 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.85s ease-in-out 0.25s infinite; }
      .eq-5 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.15s ease-in-out 0.4s infinite; }

      .hdr-label { font-family: 'Consolas', 'Courier New', monospace; font-size: 13px; font-weight: 700; letter-spacing: 2.8px; fill: #e9d5ff; }
      .hdr-tag { font-family: 'Consolas', 'Courier New', monospace; font-size: 11px; font-weight: 700; letter-spacing: 2px; fill: #c084fc; }
      .pod-idx { font-family: 'Consolas', 'Courier New', monospace; font-size: 9.5px; font-weight: 700; letter-spacing: 1.2px; fill: #8b5cf6; }
      .pod-rank { font-family: 'Consolas', 'Courier New', monospace; font-size: 10.5px; font-weight: 800; letter-spacing: 1px; }
      .pod-cat { font-family: 'Consolas', 'Courier New', monospace; font-size: 10px; font-weight: 700; letter-spacing: 1.3px; fill: #f5f3ff; }
      .pod-title { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; font-size: 10.5px; font-weight: 500; fill: #c4b5fd; }
      .pod-metric { font-family: 'Consolas', 'Courier New', monospace; font-size: 11px; font-weight: 700; letter-spacing: 0.6px; }

      @keyframes flow { 0% { stroke-dashoffset: 1100; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
      @keyframes flowRev { 0% { stroke-dashoffset: 0; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 1100; opacity: 0; } }
      @keyframes chevGlow { 0%, 100% { opacity: 0.45; } 40% { opacity: 1; } }
      @keyframes blink { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
      @keyframes sheenX { 0%, 14% { transform: translateX(-240px); opacity: 0; } 30% { opacity: 0.45; } 68% { opacity: 0.35; } 84%, 100% { transform: translateX(1360px); opacity: 0; } }
      @keyframes eqBounce { 0%, 100% { transform: scaleY(0.28); opacity: 0.55; } 50% { transform: scaleY(1); opacity: 1; } }
      @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
    </style>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#090314"/>
      <stop offset="50%" stop-color="#05020b"/>
      <stop offset="100%" stop-color="#0c031b"/>
    </linearGradient>
    <radialGradient id="ambient" cx="50%" cy="18%" r="60%">
      <stop offset="0%" stop-color="#6d28d9" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#05010a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#c084fc" stop-opacity="0.85"/>
      <stop offset="45%" stop-color="#38bdf8" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="podBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#15082a" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#090314" stop-opacity="0.86"/>
    </linearGradient>
    <linearGradient id="chevG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#c084fc"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
    <linearGradient id="sheenGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0"/>
      <stop offset="50%" stop-color="#c084fc" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
    </linearGradient>
    <pattern id="hex" width="28" height="48.5" patternUnits="userSpaceOnUse">
      <path d="M14 0 L28 8.1 L28 24.2 L14 32.3 L0 24.2 L0 8.1 Z M14 32.3 L14 48.5" fill="none" stroke="#8b5cf6" stroke-width="0.6" stroke-opacity="0.14"/>
    </pattern>
    <clipPath id="panelClip">
      <polygon points="22,0 1178,0 1200,22 1200,258 1178,280 22,280 0,258 0,22"/>
    </clipPath>
    <filter id="glowSm" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="2.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <g clip-path="url(#panelClip)">
    <rect width="1200" height="280" fill="url(#bg)"/>
    <rect width="1200" height="280" fill="url(#ambient)"/>
    <rect width="1200" height="280" fill="url(#hex)"/>
    <polygon points="-160,0 -30,0 -110,280 -240,280" fill="url(#sheenGrad)" class="sheen"/>

    <polygon points="22,1 1178,1 1199,22 1199,258 1178,279 22,279 1,258 1,22" fill="none" stroke="#4c1d95" stroke-width="1.5" stroke-opacity="0.72"/>
    <path d="M 36 1 L 1164 1" fill="none" stroke="#c084fc" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-top"/>
    <path d="M 36 279 L 1164 279" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-bot"/>

    <g fill="none" stroke="#a855f7" stroke-width="1.8" stroke-opacity="0.75">
      <polyline points="14,34 14,14 34,14"/>
      <polyline points="1166,14 1186,14 1186,34"/>
      <polyline points="14,246 14,266 34,266"/>
      <polyline points="1166,266 1186,266 1186,246"/>
    </g>

    <!-- Header -->
    <g fill="url(#chevG)">
      <polygon points="44,24 54,24 46,36 36,36" class="chev-1"/>
      <polygon points="60,24 70,24 62,36 52,36" class="chev-2"/>
      <polygon points="76,24 86,24 78,36 68,36" class="chev-3"/>
    </g>
    <text x="98" y="34" class="hdr-label">04 // GITHUB TROPHIES</text>
    <circle cx="1044" cy="30" r="3" fill="#c084fc" filter="url(#glowSm)" class="dot-live"/>
    <text x="1055" y="34" class="hdr-tag">RANKED</text>
    <g fill="#a855f7">
      <rect x="1136" y="23" width="3" height="12" rx="1" class="eq-1"/>
      <rect x="1142" y="23" width="3" height="12" rx="1" fill="#38bdf8" class="eq-2"/>
      <rect x="1148" y="23" width="3" height="12" rx="1" class="eq-3"/>
      <rect x="1154" y="23" width="3" height="12" rx="1" fill="#38bdf8" class="eq-4"/>
      <rect x="1160" y="23" width="3" height="12" rx="1" class="eq-5"/>
    </g>
    <rect x="36" y="48" width="1128" height="1.6" fill="url(#lineGrad)"/>

${podsXml}
  </g>
</svg>
`;
}

const ISO_LEVEL_COLORS = [
  { top: '#1d0c38', left: '#140728', right: '#0e051d', stroke: '#2e1065' },
  { top: '#6d28d9', left: '#5b21b6', right: '#4c1d95', stroke: '' },
  { top: '#9333ea', left: '#7e22ce', right: '#6b21a8', stroke: '' },
  { top: '#c084fc', left: '#a855f7', right: '#7c3aed', stroke: '' },
  { top: '#38bdf8', left: '#0284c7', right: '#0369a1', stroke: '#bae6fd' },
];

function buildCalendarWeeks(days) {
  const byDate = new Map();
  if (Array.isArray(days)) {
    for (const d of days) {
      if (!d || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) continue;
      const count = Number(d.count || 0);
      const level = Number(d.level || 0);
      const prev = byDate.get(d.date);
      if (!prev || count > prev.count || (count === prev.count && level > prev.level)) {
        byDate.set(d.date, { date: d.date, count, level });
      }
    }
  }

  const valid = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (valid.length === 0) {
    return Array.from({ length: 52 }, () =>
      Array.from({ length: 7 }, () => ({ date: '', level: 0, count: 0 })),
    );
  }

  const DAY_MS = 86400000;
  const toUtcDayMs = (iso) => {
    const [y, m, day] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, day);
  };

  const firstMs = toUtcDayMs(valid[0].date);
  const firstDow = new Date(firstMs).getUTCDay();
  const startSundayMs = firstMs - firstDow * DAY_MS;
  const lastMs = toUtcDayMs(valid[valid.length - 1].date);
  const totalWeeks = Math.floor((lastMs - startSundayMs) / (7 * DAY_MS)) + 1;

  const weeks = Array.from({ length: totalWeeks }, () => Array(7).fill(null));
  for (const d of valid) {
    const diffDays = Math.round((toUtcDayMs(d.date) - startSundayMs) / DAY_MS);
    const w = Math.floor(diffDays / 7);
    const dow = diffDays % 7;
    if (w >= 0 && w < totalWeeks && dow >= 0 && dow < 7) {
      weeks[w][dow] = d;
    }
  }
  return weeks;
}

function renderContributionGraphSvg(data) {
  const days = data.calendar?.days || [];
  const weeks = buildCalendarWeeks(days);
  const totalWeeks = weeks.length;

  let maxInWindow = 1;
  for (const wk of weeks) {
    for (const cell of wk) {
      if (cell) {
        const c = Number(cell.count || 0);
        if (c > maxInWindow) maxInWindow = c;
      }
    }
  }

  const Ux = 18.6;
  const Uy = 0;
  const Vx = -4.5;
  const Vy = 21.0;
  const scale = 0.74;
  const pad = (1 - scale) / 2;
  const gridW = totalWeeks * Ux + 7 * Math.abs(Vx);
  const originX = (1200 - gridW) / 2 + 7 * Math.abs(Vx) + 8;
  const originY = 178;
  const ux = Ux * scale;
  const uy = Uy * scale;
  const vx = Vx * scale;
  const vy = Vy * scale;

  const p = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;

  // Base holographic isometric grid
  const gridLines = [];
  for (let w = 0; w <= totalWeeks; w++) {
    const x1 = originX + w * Ux;
    const y1 = originY + w * Uy;
    const x2 = x1 + 7 * Vx;
    const y2 = y1 + 7 * Vy;
    gridLines.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
  }
  for (let d = 0; d <= 7; d++) {
    const x1 = originX + d * Vx;
    const y1 = originY + d * Vy;
    const x2 = x1 + totalWeeks * Ux;
    const y2 = y1 + totalWeeks * Uy;
    gridLines.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
  }

  // Painter's order 3D wave bars (row-by-row back-to-front, Sunday=0..Saturday=6 aligned)
  const bars = [];
  for (let d = 0; d < 7; d++) {
    for (let w = 0; w < totalWeeks; w++) {
      const cell = weeks[w][d];
      if (!cell) continue;
      const count = Number(cell.count || 0);
      const level = count === 0 ? 0 : Math.max(1, Math.min(4, Number(cell.level || 1)));
      const pal = ISO_LEVEL_COLORS[level];
      const h = count === 0 ? 4 : Math.min(76, 10 + Math.round(Math.pow(count / maxInWindow, 0.65) * 66));

      const bx = originX + (w + pad) * Ux + (d + pad) * Vx;
      const by = originY + (w + pad) * Uy + (d + pad) * Vy;

      const p0x = bx, p0y = by;
      const p1x = bx + ux, p1y = by + uy;
      const p2x = bx + ux + vx, p2y = by + uy + vy;
      const p3x = bx + vx, p3y = by + vy;

      const t0 = p(p0x, p0y - h);
      const t1 = p(p1x, p1y - h);
      const t2 = p(p2x, p2y - h);
      const t3 = p(p3x, p3y - h);
      const b1 = p(p1x, p1y);
      const b2 = p(p2x, p2y);
      const b3 = p(p3x, p3y);

      const delay = -((w * 0.08 + d * 0.18).toFixed(2));
      const dataAttrs = cell.date
        ? ` data-date="${escXml(cell.date)}" data-count="${count}" data-level="${level}"`
        : '';
      const topStroke = pal.stroke ? ` stroke="${pal.stroke}" stroke-width="${level === 4 ? '0.8' : '0.45'}" stroke-opacity="${level === 4 ? '0.85' : '0.55'}"` : '';

      bars.push(
        `<g class="wb"${dataAttrs} style="animation-delay:${delay}s">` +
        `<polygon points="${t3} ${t2} ${b2} ${b3}" fill="${pal.left}"/>` +
        `<polygon points="${t1} ${t2} ${b2} ${b1}" fill="${pal.right}"/>` +
        `<polygon points="${t0} ${t1} ${t2} ${t3}" fill="${pal.top}"${topStroke}/>` +
        `</g>`,
      );
    }
  }

  // Month labels along the top HUD timeline (aligned with GitHub's column layout)
  const monthLabels = [];
  let prevMonth = -1;
  for (let w = 0; w < totalWeeks; w++) {
    const firstCell = weeks[w].find((c) => c && c.date);
    if (!firstCell) continue;
    const m = Number(firstCell.date.slice(5, 7)) - 1;
    if (m !== prevMonth) {
      if (monthLabels.length > 0 && w - monthLabels[monthLabels.length - 1].w < 2) {
        monthLabels[monthLabels.length - 1] = { w, label: MONTHS_SHORT[m].toUpperCase() };
      } else {
        monthLabels.push({ w, label: MONTHS_SHORT[m].toUpperCase() });
      }
      prevMonth = m;
    }
  }
  const railStartX = originX.toFixed(1);
  const railEndX = (originX + totalWeeks * Ux).toFixed(1);
  const monthLabelsXml = [
    `<line x1="${railStartX}" y1="78" x2="${railEndX}" y2="78" stroke="#4c1d95" stroke-width="0.8" stroke-opacity="0.6"/>`,
    ...monthLabels.map(({ w, label }) => {
      const mx = (originX + w * Ux).toFixed(1);
      return `<line x1="${mx}" y1="76" x2="${mx}" y2="83" stroke="#8b5cf6" stroke-width="0.9" stroke-opacity="0.7"/>` +
        `<text x="${mx}" y="72" class="axis-lbl">${label}</text>`;
    }),
  ].join('\n      ');

  // Weekday labels (MON, WED, FRI) along the left edge of week 0
  const weekdayLabelsXml = [
    { d: 1, label: 'MON' },
    { d: 3, label: 'WED' },
    { d: 5, label: 'FRI' },
  ]
    .map(({ d, label }) => {
      const wx = (originX + (d + 0.5) * Vx - 12).toFixed(1);
      const wy = (originY + (d + 0.5) * Vy + 3).toFixed(1);
      return `<text x="${wx}" y="${wy}" text-anchor="end" class="axis-lbl">${label}</text>`;
    })
    .join('\n      ');

  const calMetrics = computeCalendarMetrics(days);
  const peakDay = data.calendar?.peakDay?.date ? data.calendar.peakDay : calMetrics.peakDay;
  const peakDateLabel = peakDay?.date
    ? fmtDateShort(peakDay.date)
    : 'N/A';
  const peakText = `${fmtNum(peakDay?.count || 0)} (${peakDateLabel})`;
  const bestStreakText = `${fmtNum(data.streak?.longestStreak || calMetrics.longestStreak || 0)} DAYS`;
  const yearTotalText = fmtNum(data.calendar?.yearTotal || calMetrics.yearTotal || 0);
  const activeDaysText = `${fmtNum(data.calendar?.activeDays || calMetrics.activeDays || 0)} DAYS`;
  const weeksTag = `${totalWeeks} WEEKS`;

  const swatches = ISO_LEVEL_COLORS.map((c, i) => {
    const sx = 1044 + i * 16;
    const stroke = i === 4 ? ' stroke="#bae6fd" stroke-width="0.7"' : '';
    return `<rect x="${sx}" y="363" width="12" height="12" rx="2" fill="${c.top}"${stroke}/>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
${COPYRIGHT_COMMENT}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 410" width="1200" height="410" role="img" aria-label="06 // Contribution Graph &#x2014; 3D Wave">
${buildMetadata('06 // Contribution Graph — 3D Wave')}
  <defs>
    <style>
      .pulse-top { stroke-dasharray: 110 990; animation: flow 4.3s linear -2s infinite; }
      .pulse-bot { stroke-dasharray: 90 1010; animation: flowRev 5.0s linear -0.9s infinite; }
      .chev-1 { animation: chevGlow 1.9s ease-in-out 0s infinite; }
      .chev-2 { animation: chevGlow 1.9s ease-in-out 0.22s infinite; }
      .chev-3 { animation: chevGlow 1.9s ease-in-out 0.44s infinite; }
      .dot-live { animation: blink 1.8s ease-in-out infinite; }
      .eq-1 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.1s ease-in-out 0s infinite; }
      .eq-2 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.9s ease-in-out 0.3s infinite; }
      .eq-3 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.25s ease-in-out 0.15s infinite; }
      .eq-4 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 0.85s ease-in-out 0.4s infinite; }
      .eq-5 { transform-box: fill-box; transform-origin: bottom; animation: eqBounce 1.15s ease-in-out 0.2s infinite; }
      .wb { animation: waveBob 4s ease-in-out infinite; }

      .hdr-label { font-family: 'Consolas', 'Courier New', monospace; font-size: 13px; font-weight: 700; letter-spacing: 2.8px; fill: #e9d5ff; }
      .hdr-tag { font-family: 'Consolas', 'Courier New', monospace; font-size: 11px; font-weight: 700; letter-spacing: 2px; fill: #38bdf8; }
      .strip-k { font-family: 'Consolas', 'Courier New', monospace; font-size: 9.5px; font-weight: 700; letter-spacing: 1.5px; fill: #c4b5fd; }
      .strip-v { font-family: 'Consolas', 'Courier New', monospace; font-size: 13px; font-weight: 700; fill: #f5f3ff; }
      .legend-lbl { font-family: 'Consolas', 'Courier New', monospace; font-size: 9.5px; font-weight: 700; letter-spacing: 1.4px; fill: #a78bfa; }
      .axis-lbl { font-family: 'Consolas', 'Courier New', monospace; font-size: 9px; font-weight: 700; letter-spacing: 1px; fill: #a78bfa; opacity: 0.85; }

      @keyframes flow { 0% { stroke-dashoffset: 1100; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
      @keyframes flowRev { 0% { stroke-dashoffset: 0; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { stroke-dashoffset: 1100; opacity: 0; } }
      @keyframes chevGlow { 0%, 100% { opacity: 0.45; } 40% { opacity: 1; } }
      @keyframes blink { 0%, 100% { opacity: 0.35; } 50% { opacity: 1; } }
      @keyframes eqBounce { 0%, 100% { transform: scaleY(0.28); opacity: 0.55; } 50% { transform: scaleY(1); opacity: 1; } }
      @keyframes waveBob { 0%, 100% { transform: translateY(0px); } 50% { transform: translateY(-6px); } }
      @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
    </style>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#090314"/>
      <stop offset="50%" stop-color="#05020b"/>
      <stop offset="100%" stop-color="#0c031b"/>
    </linearGradient>
    <radialGradient id="ambientC" cx="50%" cy="55%" r="54%">
      <stop offset="0%" stop-color="#6d28d9" stop-opacity="0.26"/>
      <stop offset="60%" stop-color="#0891b2" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="#05010a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="lineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.85"/>
      <stop offset="45%" stop-color="#a855f7" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#7c3aed" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="chevG" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
    <linearGradient id="stripBg" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#130726" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#0a0418" stop-opacity="0.9"/>
    </linearGradient>
    <pattern id="hex" width="28" height="48.5" patternUnits="userSpaceOnUse">
      <path d="M14 0 L28 8.1 L28 24.2 L14 32.3 L0 24.2 L0 8.1 Z M14 32.3 L14 48.5" fill="none" stroke="#8b5cf6" stroke-width="0.6" stroke-opacity="0.13"/>
    </pattern>
    <clipPath id="panelClip">
      <polygon points="22,0 1178,0 1200,22 1200,388 1178,410 22,410 0,388 0,22"/>
    </clipPath>
    <filter id="glowSm" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="2.1" result="b"/>
      <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>

  <g clip-path="url(#panelClip)">
    <rect width="1200" height="410" fill="url(#bg)"/>
    <rect width="1200" height="410" fill="url(#ambientC)"/>
    <rect width="1200" height="410" fill="url(#hex)"/>

    <polygon points="22,1 1178,1 1199,22 1199,388 1178,409 22,409 1,388 1,22" fill="none" stroke="#4c1d95" stroke-width="1.5" stroke-opacity="0.72"/>
    <path d="M 36 1 L 1164 1" fill="none" stroke="#38bdf8" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-top"/>
    <path d="M 36 409 L 1164 409" fill="none" stroke="#c084fc" stroke-width="2" stroke-linecap="round" filter="url(#glowSm)" class="pulse-bot"/>

    <g fill="none" stroke="#38bdf8" stroke-width="1.8" stroke-opacity="0.7">
      <polyline points="14,34 14,14 34,14"/>
      <polyline points="1166,14 1186,14 1186,34"/>
      <polyline points="14,376 14,396 34,396"/>
      <polyline points="1166,396 1186,396 1186,376"/>
    </g>

    <!-- Header -->
    <g fill="url(#chevG)">
      <polygon points="44,24 54,24 46,36 36,36" class="chev-1"/>
      <polygon points="60,24 70,24 62,36 52,36" class="chev-2"/>
      <polygon points="76,24 86,24 78,36 68,36" class="chev-3"/>
    </g>
    <text x="98" y="34" class="hdr-label">06 // CONTRIBUTION GRAPH &#x2014; 3D WAVE</text>
    <circle cx="1032" cy="30" r="3" fill="#38bdf8" filter="url(#glowSm)" class="dot-live"/>
    <text x="1043" y="34" class="hdr-tag">${escXml(weeksTag)}</text>
    <g fill="#c084fc">
      <rect x="1136" y="23" width="3" height="12" rx="1" class="eq-1"/>
      <rect x="1142" y="23" width="3" height="12" rx="1" fill="#38bdf8" class="eq-2"/>
      <rect x="1148" y="23" width="3" height="12" rx="1" class="eq-3"/>
      <rect x="1154" y="23" width="3" height="12" rx="1" fill="#38bdf8" class="eq-4"/>
      <rect x="1160" y="23" width="3" height="12" rx="1" class="eq-5"/>
    </g>
    <rect x="36" y="48" width="1128" height="1.6" fill="url(#lineGrad)"/>

    <!-- Subtle Holographic Isometric Base Grid -->
    <g stroke="#6d28d9" stroke-width="0.6" stroke-opacity="0.28">
      ${gridLines.join('\n      ')}
    </g>

    <!-- 3D Wave Isometric Bars -->
    <g>
      ${bars.join('\n      ')}
    </g>

    <!-- Calendar Axis Labels -->
    <g>
      ${monthLabelsXml}
      ${weekdayLabelsXml}
    </g>

    <!-- Bottom HUD Telemetry Strip -->
    <polygon points="44,346 1156,346 1164,354 1164,384 1156,392 44,392 36,384 36,354" fill="url(#stripBg)" stroke="#6d28d9" stroke-width="1.1"/>
    <rect x="36" y="356" width="3" height="26" fill="#38bdf8" filter="url(#glowSm)"/>

    <text x="62" y="365" class="strip-k">YEAR TOTAL</text>
    <text x="62" y="382" class="strip-v" fill="#38bdf8">${escXml(yearTotalText)}</text>

    <line x1="210" y1="354" x2="210" y2="384" stroke="#4c1d95" stroke-width="1"/>
    <text x="234" y="365" class="strip-k">PEAK DAY</text>
    <text x="234" y="382" class="strip-v" fill="#c084fc">${escXml(peakText)}</text>

    <line x1="436" y1="354" x2="436" y2="384" stroke="#4c1d95" stroke-width="1"/>
    <text x="460" y="365" class="strip-k">ACTIVE DAYS</text>
    <text x="460" y="382" class="strip-v" fill="#34d399">${escXml(activeDaysText)}</text>

    <line x1="646" y1="354" x2="646" y2="384" stroke="#4c1d95" stroke-width="1"/>
    <text x="670" y="365" class="strip-k">BEST STREAK</text>
    <text x="670" y="382" class="strip-v" fill="#e879f9">${escXml(bestStreakText)}</text>

    <!-- Neon Intensity Swatch Legend -->
    <text x="1034" y="373" text-anchor="end" class="legend-lbl">LESS</text>
    ${swatches}
    <text x="1132" y="373" class="legend-lbl">MORE</text>
  </g>
</svg>
`;
}

function renderErrorSvg(label = 'TELEMETRY TEMPORARILY UNAVAILABLE') {
  const safeLabel = escXml(label);
  return `<?xml version="1.0" encoding="UTF-8"?>
${COPYRIGHT_COMMENT}
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 62" width="1200" height="62" role="img" aria-label="${safeLabel}">
${buildMetadata(label)}
  <rect width="1200" height="62" rx="10" fill="#090314" stroke="#4c1d95" stroke-width="1.5"/>
  <text x="600" y="36" text-anchor="middle" font-family="Consolas, 'Courier New', monospace" font-size="13" font-weight="700" letter-spacing="2.2" fill="#e9d5ff">${safeLabel}</text>
</svg>
`;
}

function maxDefined(...values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  return nums.length ? Math.max(...nums) : undefined;
}

function telemetrySnapshot(d) {
  return JSON.stringify({
    profileViews: d.profileViews,
    stats: d.stats,
    streak: d.streak,
    languages: d.languages,
    calendar: d.calendar,
  });
}


async function fetchRemoteCache() {
  try {
    const raw = await fetchText(REMOTE_CACHE_URL, {}, 0);
    const parsed = JSON.parse(raw);
    return normalizeCache(parsed);
  } catch {
    return null;
  }
}

function normalizeCache(parsed) {
  if (!parsed || typeof parsed !== 'object') return structuredClone(DEFAULT_CACHE);
  return {
    ...DEFAULT_CACHE,
    ...parsed,
    stats: { ...DEFAULT_CACHE.stats, ...(parsed.stats || {}) },
    streak: { ...DEFAULT_CACHE.streak, ...(parsed.streak || {}) },
    calendar: { ...DEFAULT_CACHE.calendar, ...(parsed.calendar || {}) },
    languages: Array.isArray(parsed.languages) ? parsed.languages : [],
  };
}

function setLiveSvgHeaders(res, cacheControl) {
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function setNoCacheSvgHeaders(res) {
  setLiveSvgHeaders(res, 'max-age=0, no-cache, no-store, must-revalidate');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function setEdgeCacheSvgHeaders(res) {
  setLiveSvgHeaders(res, 'public, max-age=300, s-maxage=300, stale-while-revalidate=1800');
}

async function collectTelemetry({
  baseCache = null,
  needViews = false,
  needStats = false,
  needProfileMeta = false,
  needLanguages = false,
  needStreak = false,
  needCalendar = false,
  needIssues = true,
  needContributedTo = true,
  useRemoteFallback = false,
  requestUserAgent = '',
} = {}) {
  const prevCache = baseCache ? normalizeCache(baseCache) : structuredClone(DEFAULT_CACHE);
  const data = structuredClone(prevCache);
  const sourceStatus = {};

  const needGitHubMeta = needProfileMeta;
  const needAnyGraphQL = needStats || needProfileMeta || needLanguages || needCalendar;

  const [
    viewsRes,
    gqlRes,
    restRes,
    searchRes,
    contribRes,
    extStatsRes,
    langsRes,
    restLangsRes,
    streakRes,
  ] = await Promise.allSettled([
    needViews ? fetchProfileViews(requestUserAgent) : Promise.resolve(null),
    needAnyGraphQL && TOKEN ? fetchGitHubGraphQL() : Promise.resolve(null),
    needGitHubMeta ? fetchGitHubRest() : Promise.resolve(null),
    needStats ? fetchGitHubSearchTotals({ needIssues }) : Promise.resolve(null),
    needCalendar ? fetchPublicContributions() : Promise.resolve(null),
    needStats ? fetchExtendedStats() : Promise.resolve(null),
    needLanguages ? fetchTopLanguages() : Promise.resolve(null),
    needLanguages && !TOKEN ? fetchGitHubRestLanguages({ bypassCache: !useRemoteFallback }) : Promise.resolve(null),
    needStreak ? fetchStreakStats() : Promise.resolve(null),
  ]);

  const g = gqlRes.status === 'fulfilled' ? gqlRes.value : null;
  let r = restRes.status === 'fulfilled' ? restRes.value : null;
  const srch = searchRes.status === 'fulfilled' ? searchRes.value : null;
  const c = contribRes.status === 'fulfilled' ? contribRes.value : null;
  const e = extStatsRes.status === 'fulfilled' ? extStatsRes.value : null;
  const l = langsRes.status === 'fulfilled' ? langsRes.value : null;
  const restLangs = restLangsRes.status === 'fulfilled' ? restLangsRes.value : null;
  const s = streakRes.status === 'fulfilled' ? streakRes.value : null;

  const needLazyLangRest = needLanguages && !(g?.languages?.length || restLangs?.length || l?.length);
  const needLazyStatsRest = needStats && !g && !e;
  let lazyRestStatus = null;
  if (!r && (needLazyLangRest || needLazyStatsRest)) {
    try {
      r = await fetchGitHubRest({ includeLanguageBytes: needLazyLangRest });
      lazyRestStatus = r ? 'LIVE (lazy fallback)' : 'FAIL (empty)';
    } catch (err) {
      lazyRestStatus = `FAIL (${err?.message || 'error'})`;
    }
  }

  const hasLiveViews = viewsRes.status === 'fulfilled' && typeof viewsRes.value === 'number' && viewsRes.value > 0;
  const hasLiveCalendar = Boolean(g?.calendarDays?.length || c?.days?.length);
  const profileMetaNeedFallback = needProfileMeta && (
    typeof (g?.followers ?? r?.followers) !== 'number' ||
    maxDefined(g?.repos, r?.repos) === undefined
  );
  const statsNeedFallback = needStats && (
    maxDefined(g?.stars, r?.stars, e?.stars) === undefined ||
    (g?.commits === undefined && srch?.commits === undefined) ||
    (g?.prs === undefined && srch?.prs === undefined) ||
    (needIssues && g?.issues === undefined && srch?.issues === undefined) ||
    (needContributedTo && maxDefined(g?.contributedTo, e?.contributedTo) === undefined)
  );
  const needsRemoteFallback =
    !baseCache &&
    useRemoteFallback &&
    (
      (needViews && !hasLiveViews) ||
      profileMetaNeedFallback ||
      statsNeedFallback ||
      (needLanguages && !(g?.languages?.length || restLangs?.length || l?.length || r?.languages?.length)) ||
      (needCalendar && !hasLiveCalendar) ||
      (needStreak && (!s || !hasLiveCalendar))
    );

  const remote = needsRemoteFallback ? await fetchRemoteCache() : null;
  const fallback = baseCache ? prevCache : (remote || prevCache);

  if (needViews) {
    if (hasLiveViews) {
      data.profileViews = viewsRes.value;
      sourceStatus.views = 'LIVE';
    } else {
      data.profileViews = fallback.profileViews || 4352;
      sourceStatus.views = viewsRes.status === 'rejected' ? `CACHE (${viewsRes.reason?.message})` : 'CACHE (empty)';
    }
  }

  if (g?.name) data.name = g.name;
  else if (r?.name) data.name = r.name;
  else if (fallback.name) data.name = fallback.name;

  const createdAt = g?.createdAt || r?.createdAt || null;

  if (needAnyGraphQL) {
    sourceStatus.graphql = !TOKEN
      ? 'SKIPPED (no token)'
      : g ? 'LIVE' : `FAIL (${gqlRes.status === 'rejected' ? gqlRes.reason?.message : 'empty'})`;
  }
  if (lazyRestStatus) {
    sourceStatus.rest = lazyRestStatus;
  } else if (needGitHubMeta) {
    sourceStatus.rest = r ? 'LIVE' : `FAIL (${restRes.status === 'rejected' ? restRes.reason?.message : 'empty'})`;
  }
  if (needStats) {
    sourceStatus.search = srch ? 'LIVE' : `FAIL (${searchRes.status === 'rejected' ? searchRes.reason?.message : 'empty'})`;
    sourceStatus.extendedStats = e ? 'LIVE' : `FAIL (${extStatsRes.status === 'rejected' ? extStatsRes.reason?.message : 'empty'})`;
    data.stats = { ...fallback.stats };

    const liveFollowers = g?.followers ?? r?.followers;
    if (typeof liveFollowers === 'number') data.stats.followers = liveFollowers;

    const liveRepos = maxDefined(g?.repos, r?.repos);
    if (liveRepos !== undefined) data.stats.repos = liveRepos;

    const liveStars = maxDefined(g?.stars, r?.stars, e?.stars);
    if (liveStars !== undefined) data.stats.stars = liveStars;

    const liveCommits = maxDefined(g?.commits, srch?.commits, e?.commits);
    if (liveCommits !== undefined) {
      data.stats.commits = (g?.commits !== undefined || srch?.commits !== undefined)
        ? liveCommits
        : Math.max(liveCommits, fallback.stats.commits || 0);
    }

    const livePrs = maxDefined(g?.prs, srch?.prs, e?.prs);
    if (livePrs !== undefined) {
      data.stats.prs = (g?.prs !== undefined || srch?.prs !== undefined)
        ? livePrs
        : Math.max(livePrs, fallback.stats.prs || 0);
    }

    const liveIssues = maxDefined(g?.issues, srch?.issues, e?.issues);
    if (liveIssues !== undefined && (needIssues || g?.issues !== undefined || e?.issues !== undefined)) {
      data.stats.issues = (g?.issues !== undefined || srch?.issues !== undefined)
        ? liveIssues
        : Math.max(liveIssues, fallback.stats.issues || 0);
    }

    const liveContributedTo = maxDefined(g?.contributedTo, e?.contributedTo);
    if (liveContributedTo !== undefined) data.stats.contributedTo = liveContributedTo;

    if (e?.rank) {
      data.stats.rank = e.rank;
      data.stats.rankPercent = e.rankPercent || rankToPercent(e.rank);
    } else if (liveCommits !== undefined || livePrs !== undefined || liveStars !== undefined || liveFollowers !== undefined) {
      const fallbackRank = computeFallbackRank(data.stats);
      data.stats.rank = fallbackRank.rank;
      data.stats.rankPercent = fallbackRank.rankPercent;
    }
  }

  if (needLanguages) {
    if (g?.languages?.length) {
      data.languages = g.languages;
      sourceStatus.languages = 'LIVE (graphql)';
    } else if (restLangs?.length) {
      data.languages = restLangs;
      sourceStatus.languages = 'LIVE (github rest bytes)';
    } else if (l?.length) {
      data.languages = l;
      sourceStatus.languages = 'LIVE (top-langs fallback)';
    } else if (r?.languages?.length) {
      data.languages = r.languages;
      sourceStatus.languages = 'LIVE (rest fallback)';
    } else {
      data.languages = fallback.languages || [];
      sourceStatus.languages = langsRes.status === 'rejected' ? `CACHE (${langsRes.reason?.message})` : 'CACHE (empty)';
    }
  }

  let chosenCalendar = null;
  if (needCalendar) {
    if (g?.calendarDays?.length && c?.days?.length) {
      const gqlTotal = g.yearTotal ?? g.calendarDays.reduce((acc, d) => acc + Number(d.count || 0), 0);
      const pubTotal = c.yearTotal ?? c.days.reduce((acc, d) => acc + Number(d.count || 0), 0);
      if (pubTotal > gqlTotal) {
        chosenCalendar = { days: c.days, yearTotal: pubTotal };
        sourceStatus.calendar = 'LIVE (public HTML, higher total)';
      } else {
        chosenCalendar = { days: g.calendarDays, yearTotal: gqlTotal };
        sourceStatus.calendar = 'LIVE (graphql)';
      }
    } else if (g?.calendarDays?.length) {
      chosenCalendar = {
        days: g.calendarDays,
        yearTotal: g.yearTotal ?? g.calendarDays.reduce((acc, d) => acc + Number(d.count || 0), 0),
      };
      sourceStatus.calendar = 'LIVE (graphql)';
    } else if (c?.days?.length) {
      chosenCalendar = {
        days: c.days,
        yearTotal: c.yearTotal ?? c.days.reduce((acc, d) => acc + Number(d.count || 0), 0),
      };
      sourceStatus.calendar = 'LIVE (public HTML)';
    } else {
      data.calendar = { ...fallback.calendar };
      sourceStatus.calendar = contribRes.status === 'rejected' ? `CACHE (${contribRes.reason?.message})` : 'CACHE (empty)';
    }

    if (chosenCalendar) {
      data.calendar.days = chosenCalendar.days;
      const calMetricsNow = computeCalendarMetrics(chosenCalendar.days);
      data.calendar.yearTotal = Math.max(calMetricsNow.yearTotal, chosenCalendar.yearTotal || 0);
      data.calendar.activeDays = calMetricsNow.activeDays;
      data.calendar.peakDay = calMetricsNow.peakDay;
    }
  }

  const calMetrics = computeCalendarMetrics(data.calendar.days);

  if (needStreak) {
    data.streak = { ...fallback.streak };
    if (s) {
      sourceStatus.streak = 'LIVE (streak-stats + calendar)';
    } else if (chosenCalendar) {
      sourceStatus.streak = 'LIVE (calendar fallback)';
    } else {
      sourceStatus.streak = streakRes.status === 'rejected' ? `CACHE (${streakRes.reason?.message})` : 'CACHE (empty)';
    }

    const liveTotalContribs = maxDefined(
      s?.totalContributions,
      chosenCalendar ? calMetrics.yearTotal : undefined,
      fallback.streak?.totalContributions,
    );
    if (liveTotalContribs !== undefined) data.streak.totalContributions = liveTotalContribs;

    if (s?.totalRange) data.streak.totalRange = s.totalRange;
    else if (createdAt && !data.streak.totalRange) {
      data.streak.totalRange = `${fmtDateShort(createdAt.slice(0, 10), true)} - Present`;
    }

    if (chosenCalendar || s) {
      if (chosenCalendar) {
        data.streak.currentStreak = calMetrics.currentStreak;
        data.streak.currentRange = calMetrics.currentStreak > 0 ? calMetrics.currentRange : 'Start Today';
      } else if (s && typeof s.currentStreak === 'number') {
        data.streak.currentStreak = s.currentStreak;
        data.streak.currentRange = s.currentStreak > 0 ? (s.currentRange || '') : 'Start Today';
      }

      const extLong = typeof s?.longestStreak === 'number' ? s.longestStreak : 0;
      if (chosenCalendar && calMetrics.longestStreak >= extLong && calMetrics.longestStreak > 0) {
        data.streak.longestStreak = calMetrics.longestStreak;
        data.streak.longestRange = calMetrics.longestRange || s?.longestRange || '';
      } else if (s && typeof s.longestStreak === 'number') {
        data.streak.longestStreak = s.longestStreak;
        data.streak.longestRange = s.longestRange || calMetrics.longestRange || '';
      }
    }
  }

  const liveSuccessCount = [
    needViews && hasLiveViews,
    g, r, srch, c, e, l, restLangs, s,
  ].filter(Boolean).length;

  return { data, sourceStatus, liveSuccessCount, prevCache };
}

module.exports = {
  USERNAME,
  DEFAULT_CACHE,
  parseIntSafe,
  rankToPercent,
  clearLangCache,
  normalizeCache,
  telemetrySnapshot,
  assertValidSvg,
  fetchRemoteCache,
  collectTelemetry,
  renderProfileViewsSvg,
  renderStatsSvg,
  evaluateTrophy,
  renderTrophiesSvg,
  buildCalendarWeeks,
  renderContributionGraphSvg,
  renderErrorSvg,
  setNoCacheSvgHeaders,
  setEdgeCacheSvgHeaders,
};
