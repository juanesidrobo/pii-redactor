# Changelog

## 0.4.0-beta.1

### Added

- Per-tenant API keys, mapping and idempotency isolation, and rate limits.
- Key rotation with up to two concurrent keys per tenant.
- Redis readiness (`/health`) and process liveness (`/live`).
- Security regression tests, Redis integration tests, and CI with dependency auditing, secret and vulnerability scanning, and a Docker build.

### Security and behavior

- Redis reserves and completes Redact idempotency records atomically. Restore invalidates the related idempotency record when it consumes the mapping.
- Restore rejects duplicate restorable placeholders before consuming a mapping.
- The n8n node requires HTTPS for remote URLs and disables redirects.
- API errors and n8n's continue-on-fail output do not intentionally include request data or internal error messages.
- Compose binds the API to host loopback and limits container privileges and resources.

### Migration

- The default request body limit is 256 KB and the default text length limit is 250,000 characters. The API and development environment require Node.js 22 or later.
- `API_KEY` is still available for a single tenant. Use `API_KEYS_JSON` for multiple tenants.
- Mappings created by 0.3.x cannot be restored after this upgrade. Let pending mappings finish or expire before upgrading, or plan for those requests to fail.

## 0.3.2

- Fixed sentence-final email handling and phone false positives.
- Added regression fixtures and PHONE, MIX, and CARD contract tests.

## 0.3.1

- Stopped copying the original input into the n8n node output.
