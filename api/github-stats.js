/**
 * Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.
 * Proprietary live GitHub stats & telemetry SVG serverless endpoint.
 * Unauthorized copying, reuse, hotlinking, modification, or redistribution is strictly prohibited.
 * See LICENSE and NOTICE.md for full terms.
 */

'use strict';

const {
  collectTelemetry,
  renderStatsSvg,
  assertValidSvg,
  setEdgeCacheSvgHeaders,
} = require('../lib/telemetry');

module.exports = async function handler(req, res) {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'HEAD') {
    setEdgeCacheSvgHeaders(res);
    return res.status(200).end();
  }

  if (method !== 'GET') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method Not Allowed');
  }

  const { data } = await collectTelemetry({
    needStats: true,
    needLanguages: true,
    needStreak: true,
    needCalendar: true,
    useRemoteFallback: true,
  });
  const svg = assertValidSvg('github-stats.svg', renderStatsSvg(data));
  setEdgeCacheSvgHeaders(res);
  return res.status(200).send(svg);
};
