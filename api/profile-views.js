/**
 * Copyright (c) 2026 Jonny Candes (@Ph4n70mC0de). All Rights Reserved.
 * Proprietary live profile views SVG serverless endpoint.
 * Unauthorized copying, reuse, hotlinking, modification, or redistribution is strictly prohibited.
 * See LICENSE and NOTICE.md for full terms.
 */

'use strict';

const {
  collectTelemetry,
  renderProfileViewsSvg,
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
    const requestUserAgent = (req.headers && req.headers['user-agent']) || '';
    const { data } = await collectTelemetry({
      needViews: true,
      useRemoteFallback: true,
      requestUserAgent,
    });
    const svg = assertValidSvg('profile-views.svg', renderProfileViewsSvg(data));
    setNoCacheSvgHeaders(res);
    return res.status(200).send(svg);
  } catch (err) {
    console.error('[api/profile-views] Render failed:', err);
    setNoCacheSvgHeaders(res);
    return res.status(500).send(renderErrorSvg('TELEMETRY // TEMPORARILY UNAVAILABLE'));
  }
};
