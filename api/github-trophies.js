/**
 * Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.
 * Proprietary live GitHub trophies SVG serverless endpoint.
 * Unauthorized copying, reuse, hotlinking, modification, or redistribution is strictly prohibited.
 * See LICENSE and NOTICE.md for full terms.
 */

'use strict';

const {
  collectTelemetry,
  renderTrophiesSvg,
  renderErrorSvg,
  assertValidSvg,
  setNoCacheSvgHeaders,
} = require('../lib/telemetry');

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

  try {
    const { data } = await collectTelemetry({
      needStats: true,
      needProfileMeta: true,
      needStreak: true,
      needCalendar: true,
      needIssues: false,
      needContributedTo: false,
      useRemoteFallback: true,
    });
    const svg = assertValidSvg('github-trophies.svg', renderTrophiesSvg(data));
    setNoCacheSvgHeaders(res);
    return res.status(200).send(svg);
  } catch (err) {
    console.error('[api/github-trophies] Render failed:', err);
    setNoCacheSvgHeaders(res);
    return res.status(500).send(renderErrorSvg('TELEMETRY // TEMPORARILY UNAVAILABLE'));
  }
};
