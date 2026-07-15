'use strict';

const { createHash, randomUUID, timingSafeEqual } = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const helmet = require('helmet');
const { redact, restore } = require('../redact');
const { DEFAULT_PHONE_COUNTRY, resolvePhoneCountry } = require('../detectors/phone');

function secureEqual(actual, expected) {
  const actualBuffer = Buffer.from(actual || '');
  const expectedBuffer = Buffer.from(expected || '');
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

function createApp(options) {
  if (!options?.store) throw new TypeError('store is required');
  if (!options.apiKey) throw new TypeError('apiKey is required');

  const store = options.store;
  const apiKey = options.apiKey;
  const ttlSeconds = options.ttlSeconds || 900;
  const defaultPhoneCountry = resolvePhoneCountry({
    phoneCountry: options.defaultPhoneCountry || DEFAULT_PHONE_COUNTRY,
  });
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: options.bodyLimit || '1mb' }));
  app.use(rateLimit({
    windowMs: options.rateLimitWindowMs || 60_000,
    limit: options.rateLimitMax || 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  }));

  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  app.use((req, res, next) => {
    if (!secureEqual(req.get('x-api-key'), apiKey)) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    next();
  });

  app.post('/v1/redact', async (req, res, next) => {
    try {
      const { text } = req.body || {};
      const phoneCountry = resolvePhoneCountry({
        phoneCountry: req.body?.phoneCountry || defaultPhoneCountry,
      });
      const idempotencyKey = req.get('x-idempotency-key');
      const bodyHash = createHash('sha256')
        .update(JSON.stringify({ text: typeof text === 'string' ? text : '', phoneCountry }))
        .digest('hex');

      if (idempotencyKey) {
        const cached = await store.getIdempotency(idempotencyKey);
        if (cached && cached.bodyHash !== bodyHash) {
          return res.status(409).json({ error: 'idempotency_key_reused' });
        }
        if (cached) return res.status(200).json(cached.response);
      }

      const result = redact(text, { phoneCountry });
      const requestId = randomUUID();
      await store.saveMapping(requestId, result.map, ttlSeconds);
      const response = {
        requestId,
        maskedText: result.maskedText,
        entitiesFound: result.entitiesFound,
        phoneCountry,
        expiresIn: ttlSeconds,
      };

      if (idempotencyKey) {
        await store.saveIdempotency(idempotencyKey, { bodyHash, response }, ttlSeconds);
      }
      console.info('PII redacted', { requestId, entitiesFound: result.entitiesFound });
      return res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  });

  app.post('/v1/restore', async (req, res, next) => {
    try {
      const { requestId, text } = req.body || {};
      if (typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/i.test(requestId)) {
        return res.status(400).json({ error: 'invalid_request_id' });
      }
      if (typeof text !== 'string') return res.status(400).json({ error: 'text_must_be_a_string' });

      const map = await store.consumeMapping(requestId);
      if (!map) return res.status(404).json({ error: 'mapping_not_found_or_expired' });
      const restoredText = restore(text, map);
      console.info('PII mapping consumed', { requestId });
      return res.status(200).json({ requestId, restoredText });
    } catch (error) {
      next(error);
    }
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof TypeError || error instanceof RangeError || error?.type === 'entity.too.large') {
      return res.status(400).json({ error: error.message });
    }
    console.error('Request failed', { name: error.name, message: error.message });
    return res.status(500).json({ error: 'internal_error' });
  });

  return app;
}

module.exports = { createApp };
