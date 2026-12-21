#!/usr/bin/env node
/**
 * Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.
 * Proprietary - All Rights Reserved. Unauthorized copying, reuse, modification, or redistribution is strictly prohibited. See LICENSE and NOTICE.md.
 * Zero-dependency CLI telemetry generator (delegates to shared lib/telemetry.js).
 * Generates:
 *   - data/telemetry-cache.json
 *   - assets/profile-views.svg
 *   - assets/github-stats.svg
 *   - assets/github-trophies.svg
 *   - assets/contribution-graph.svg
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import telemetry from '../lib/telemetry.js';

const {
  USERNAME,
  DEFAULT_CACHE,
  normalizeCache,
  telemetrySnapshot,
  assertValidSvg,
  collectTelemetry,
  renderProfileViewsSvg,
  renderStatsSvg,
  renderTrophiesSvg,
  renderContributionGraphSvg,
} = telemetry;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ASSETS_DIR = path.join(ROOT, 'assets');
const DATA_DIR = path.join(ROOT, 'data');
const CACHE_PATH = path.join(DATA_DIR, 'telemetry-cache.json');

async function readCache() {
  try {
    const raw = await fs.readFile(CACHE_PATH, 'utf8');
    return normalizeCache(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_CACHE);
  }
}

async function main() {
  const prevCache = await readCache();
  const { data, sourceStatus, liveSuccessCount } = await collectTelemetry({
    baseCache: prevCache,
    needViews: true,
    needStats: true,
    needProfileMeta: true,
    needLanguages: true,
    needStreak: true,
    needCalendar: true,
    useRemoteFallback: false,
  });

  if (liveSuccessCount === 0 && !prevCache.updatedAt) {
    throw new Error('All live GitHub telemetry sources failed and no cache exists.');
  }

  const changed = !prevCache.updatedAt || telemetrySnapshot(data) !== telemetrySnapshot(prevCache);
  data.updatedAt = changed ? new Date().toISOString() : prevCache.updatedAt;

  const profileViewsSvg = assertValidSvg('profile-views.svg', renderProfileViewsSvg(data));
  const githubStatsSvg = assertValidSvg('github-stats.svg', renderStatsSvg(data));
  const githubTrophiesSvg = assertValidSvg('github-trophies.svg', renderTrophiesSvg(data));
  const contributionGraphSvg = assertValidSvg('contribution-graph.svg', renderContributionGraphSvg(data));

  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  await Promise.all([
    fs.writeFile(CACHE_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8'),
    fs.writeFile(path.join(ASSETS_DIR, 'profile-views.svg'), profileViewsSvg, 'utf8'),
    fs.writeFile(path.join(ASSETS_DIR, 'github-stats.svg'), githubStatsSvg, 'utf8'),
    fs.writeFile(path.join(ASSETS_DIR, 'github-trophies.svg'), githubTrophiesSvg, 'utf8'),
    fs.writeFile(path.join(ASSETS_DIR, 'contribution-graph.svg'), contributionGraphSvg, 'utf8'),
  ]);

  console.log(`Generated futuristic HUD SVGs for @${USERNAME} (${liveSuccessCount} live sources, changed=${changed}):`);
  for (const [k, v] of Object.entries(sourceStatus)) {
    console.log(`  [source:${k}] ${v}`);
  }
  console.log(`  Views: ${data.profileViews} | Commits: ${data.stats.commits} | PRs: ${data.stats.prs} | Stars: ${data.stats.stars} | Repos: ${data.stats.repos} | Followers: ${data.stats.followers} | Rank: ${data.stats.rank}`);
  console.log(`  Streak: ${data.streak.currentStreak} current (${data.streak.currentRange}) / ${data.streak.longestStreak} longest (${data.streak.longestRange}) / ${data.streak.totalContributions} total`);
  console.log(`  Languages: ${data.languages.map((lang) => `${lang.name} ${lang.pct}%`).join(', ')}`);
  console.log(`  Calendar: ${data.calendar.days.length} days, yearTotal=${data.calendar.yearTotal}, active=${data.calendar.activeDays}, peak=${data.calendar.peakDay.count} (${data.calendar.peakDay.date})`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
