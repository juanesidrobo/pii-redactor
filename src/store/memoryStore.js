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

  async saveMapping(requestId, map, ttlSeconds) {
    this.setWithExpiry(this.mappings, requestId, map, ttlSeconds);
  }

  async consumeMapping(requestId) {
    const entry = this.mappings.get(requestId);
    if (!entry) return null;
    clearTimeout(entry.timer);
    this.mappings.delete(requestId);
    return entry.value;
  }

  async getIdempotency(key) {
    return this.idempotency.get(key)?.value || null;
  }

  async saveIdempotency(key, value, ttlSeconds) {
    if (!this.idempotency.has(key)) this.setWithExpiry(this.idempotency, key, value, ttlSeconds);
  }
}

module.exports = { MemoryStore };
