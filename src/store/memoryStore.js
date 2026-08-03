'use strict';

class MemoryStore {
  constructor() {
    this.mappings = new Map();
    this.idempotency = new Map();
  }

  setWithExpiry(collection, key, value, ttlSeconds) {
    const previous = collection.get(key);
    if (previous) clearTimeout(previous.timer);
    const timer = setTimeout(() => collection.delete(key), ttlSeconds * 1000);
    timer.unref();
    collection.set(key, { value, timer });
  }

  mappingKey(tenantId, requestId) {
    return `${tenantId}:${requestId}`;
  }

  idempotencyKey(tenantId, key) {
    return `${tenantId}:${key}`;
  }

  async saveMapping(tenantId, requestId, map, ttlSeconds, idempotencyKey = null) {
    this.setWithExpiry(
      this.mappings,
      this.mappingKey(tenantId, requestId),
      { map, idempotencyKey },
      ttlSeconds,
    );
  }

  async getMapping(tenantId, requestId) {
    return this.mappings.get(this.mappingKey(tenantId, requestId))?.value.map || null;
  }

  async consumeMapping(tenantId, requestId) {
    const key = this.mappingKey(tenantId, requestId);
    const entry = this.mappings.get(key);
    if (!entry) return null;
    clearTimeout(entry.timer);
    this.mappings.delete(key);
    if (entry.value.idempotencyKey) {
      const idempotencyStorageKey = this.idempotencyKey(tenantId, entry.value.idempotencyKey);
      const idempotencyEntry = this.idempotency.get(idempotencyStorageKey);
      if (idempotencyEntry) clearTimeout(idempotencyEntry.timer);
      this.idempotency.delete(idempotencyStorageKey);
    }
    return entry.value.map;
  }

  async deleteMapping(tenantId, requestId) {
    const key = this.mappingKey(tenantId, requestId);
    const entry = this.mappings.get(key);
    if (entry) clearTimeout(entry.timer);
    this.mappings.delete(key);
  }

  async reserveIdempotency(tenantId, key, bodyHash, ttlSeconds) {
    const storageKey = this.idempotencyKey(tenantId, key);
    const existing = this.idempotency.get(storageKey)?.value;
    if (existing) return existing;

    const reservation = { status: 'processing', bodyHash };
    this.setWithExpiry(this.idempotency, storageKey, reservation, ttlSeconds);
    return null;
  }

  async saveMappingAndCompleteIdempotency(
    tenantId,
    requestId,
    map,
    ttlSeconds,
    idempotencyKey,
    bodyHash,
    response,
  ) {
    const storageKey = this.idempotencyKey(tenantId, idempotencyKey);
    const existing = this.idempotency.get(storageKey)?.value;
    if (!existing || existing.status !== 'processing' || existing.bodyHash !== bodyHash) return false;

    this.setWithExpiry(
      this.mappings,
      this.mappingKey(tenantId, requestId),
      { map, idempotencyKey },
      ttlSeconds,
    );
    this.setWithExpiry(
      this.idempotency,
      storageKey,
      { status: 'complete', bodyHash, response },
      ttlSeconds,
    );
    return true;
  }

  async releaseIdempotency(tenantId, key, bodyHash) {
    const storageKey = this.idempotencyKey(tenantId, key);
    const entry = this.idempotency.get(storageKey);
    if (!entry || entry.value.status !== 'processing' || entry.value.bodyHash !== bodyHash) return;
    clearTimeout(entry.timer);
    this.idempotency.delete(storageKey);
  }

  async isReady() {
    return true;
  }
}

module.exports = { MemoryStore };
