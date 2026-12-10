# API errors

| Status | Code or endpoint | Suggested action |
|---|---|---|
| 400 | `invalid_json`, `invalid_request`, `invalid_request_id`, `text_must_be_a_string` | Correct the request before retrying. |
| 400 | `invalid_idempotency_key` | Use 1–128 letters, digits, or `.`, `_`, `:`, `-`. |
| 400 | `duplicate_placeholder` | Correct the Restore text. This rejection does not consume the mapping. |
| 401 | `unauthorized` | Check the API key in the n8n credential and tenant configuration. |
| 404 | `mapping_not_found_or_expired` | Check the tenant and request ID. A missing, expired, consumed, or different-tenant mapping has the same response; restart from Redact if necessary. |
| 409 | `idempotency_key_reused` | Do not reuse a Redact key for a different payload. |
| 409 | `idempotency_request_in_progress` | Retry Redact with backoff using the same key and payload. |
| 413 | `payload_too_large` | Reduce the request body. |
| 429 | `rate_limit_exceeded` | Reduce the request rate and back off before retrying Redact. |
| 500 | `internal_error` | Check service logs privately. A failed or lost Restore response does not prove the mapping was left intact. |
| 503 | `/health` returns `unavailable` | Check Redis readiness and connectivity. |

Do not blindly retry Restore after a timeout or transport error: the first request may already have consumed the mapping.
