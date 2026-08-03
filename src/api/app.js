'use strict';

const { createHash, randomUUID, timingSafeEqual } = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');
const { redact, restore, validateRestoreText } = require('../redact');
const { DEFAULT_PHONE_COUNTRY, resolvePhoneCountry } = require('../detectors/phone');

const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const REQUEST_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function digest(value) {
  return createHash('sha256').update(String(value || '')).digest();
}

function prepareCredentials(options) {
  const entries = options.apiKeys
    ? Object.entries(options.apiKeys)
    : [['default', options.apiKey]];

  const credentials = entries.flatMap(([tenantId, configuredKeys]) => (
    (Array.isArray(configuredKeys) ? configuredKeys : [configuredKeys])
      .filter((apiKey) => typeof apiKey === 'string' && apiKey.length > 0)
      .map((apiKey) => ({ tenantId, digest: digest(apiKey) }))
  ));
  if (credentials.length === 0) throw new TypeError('at least one API key is required');
  return credentials;
}

function authenticate(rawApiKey, credentials) {
  const actualDigest = digest(rawApiKey);
  let tenantId = null;
  for (const credential of credentials) {
    if (timingSafeEqual(actualDigest, credential.digest)) tenantId = credential.tenantId;
  }
  return tenantId;
}

function createApp(options) {
  if (!options?.store) throw new TypeError('store is required');

  const store = options.store;
  const credentials = prepareCredentials(options);
  const ttlSeconds = options.ttlSeconds || 900;
  const maxTextLength = options.maxTextLength || 250_000;
  const defaultPhoneCountry = resolvePhoneCountry({
    phoneCountry: options.defaultPhoneCountry || DEFAULT_PHONE_COUNTRY,
  });
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', options.trustProxy ?? false);
  app.use(helmet());

  app.get('/live', (req, res) => res.json({ status: 'ok' }));
  app.get('/health', rateLimit({
    windowMs: 60_000,
    limit: options.healthRateLimitMax || 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'rate_limit_exceeded' }),
  }), async (req, res) => {
    try {
      const ready = typeof store.isReady !== 'function' || await store.isReady();
      return res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
    } catch {
      return res.status(503).json({ status: 'unavailable' });
    }
  });

  const unauthenticatedLimiter = rateLimit({
    windowMs: options.unauthenticatedRateLimitWindowMs || 60_000,
    limit: options.unauthenticatedRateLimitMax || 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'rate_limit_exceeded' }),
  });

  app.use((req, res, next) => {
    const tenantId = authenticate(req.get('x-api-key'), credentials);
    if (!tenantId) {
      return unauthenticatedLimiter(req, res, () => (
        res.status(401).json({ error: 'unauthorized' })
      ));
    }
    req.auth = { tenantId };
    return next();
  });

  app.use(rateLimit({
    windowMs: options.rateLimitWindowMs || 60_000,
    limit: options.rateLimitMax || 120,
    keyGenerator: (req) => req.auth.tenantId,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => res.status(429).json({ error: 'rate_limit_exceeded' }),
  }));
  app.use(express.json({ limit: options.bodyLimit || '256kb' }));

  app.post('/v1/redact', async (req, res, next) => {
    const tenantId = req.auth.tenantId;
    const idempotencyKey = req.get('x-idempotency-key');
    let bodyHash;
    let reservationCreated = false;
    let requestId;
    let mappingSaved = false;

    try {
      const { text } = req.body || {};
      const phoneCountry = resolvePhoneCountry({
        phoneCountry: req.body?.phoneCountry || defaultPhoneCountry,
      });

      if (idempotencyKey && !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
        return res.status(400).json({ error: 'invalid_idempotency_key' });
      }

      bodyHash = createHash('sha256')
        .update(JSON.stringify({ text: typeof text === 'string' ? text : '', phoneCountry }))
        .digest('hex');

      if (idempotencyKey) {
        const existing = await store.reserveIdempotency(
          tenantId,
          idempotencyKey,
          bodyHash,
          ttlSeconds,
        );
        if (existing?.bodyHash !== undefined && existing.bodyHash !== bodyHash) {
          return res.status(409).json({ error: 'idempotency_key_reused' });
        }
        if (existing?.status === 'complete') return res.status(200).json(existing.response);
        if (existing?.status === 'processing') {
          return res.status(409).json({ error: 'idempotency_request_in_progress' });
        }
        reservationCreated = true;
      }

      const result = redact(text, { phoneCountry, maxTextLength });
      requestId = randomUUID();
      const response = {
        requestId,
        maskedText: result.maskedText,
        entitiesFound: result.entitiesFound,
        phoneCountry,
        expiresIn: ttlSeconds,
      };

      if (idempotencyKey) {
        const completed = await store.saveMappingAndCompleteIdempotency(
          tenantId,
          requestId,
          result.map,
          ttlSeconds,
          idempotencyKey,
          bodyHash,
          response,
        );
        if (!completed) throw new Error('idempotency reservation was lost');
      } else {
        await store.saveMapping(tenantId, requestId, result.map, ttlSeconds);
      }
      mappingSaved = true;
      console.info('PII redacted', { requestId, entitiesFound: result.entitiesFound });
      return res.status(200).json(response);
    } catch (error) {
      if (reservationCreated && idempotencyKey && bodyHash) {
        try {
          await store.releaseIdempotency(tenantId, idempotencyKey, bodyHash);
        } catch (releaseError) {
          console.error('Idempotency reservation cleanup failed', { message: releaseError.message });
        }
      }
      if (mappingSaved && requestId) {
        try {
          await store.deleteMapping(tenantId, requestId);
        } catch (deleteError) {
          console.error('Orphan mapping cleanup failed', { requestId, message: deleteError.message });
        }
      }
      return next(error);
    }
  });

  app.post('/v1/restore', async (req, res, next) => {
    try {
      const { requestId, text } = req.body || {};
      const tenantId = req.auth.tenantId;
      if (typeof requestId !== 'string' || !REQUEST_ID_PATTERN.test(requestId)) {
        return res.status(400).json({ error: 'invalid_request_id' });
      }
      if (typeof text !== 'string') return res.status(400).json({ error: 'text_must_be_a_string' });

      const pendingMap = await store.getMapping(tenantId, requestId);
      if (!pendingMap) return res.status(404).json({ error: 'mapping_not_found_or_expired' });
      validateRestoreText(text, pendingMap, { maxTextLength });

      const map = await store.consumeMapping(tenantId, requestId);
      if (!map) return res.status(404).json({ error: 'mapping_not_found_or_expired' });
      const restoredText = restore(text, map, { maxTextLength });
      console.info('PII mapping consumed', { requestId });
      return res.status(200).json({ requestId, restoredText });
    } catch (error) {
      return next(error);
    }
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid_json' });
    }
    if (error?.type === 'entity.too.large') {
      return res.status(413).json({ error: 'payload_too_large' });
    }
    if (error?.code === 'duplicate_placeholder') {
      return res.status(400).json({ error: 'duplicate_placeholder' });
    }
    if (error instanceof TypeError || error instanceof RangeError) {
      return res.status(400).json({ error: 'invalid_request' });
    }
    console.error('Request failed', { name: error.name, message: error.message });
    return res.status(500).json({ error: 'internal_error' });
  });

  return app;
}

module.exports = { createApp };
