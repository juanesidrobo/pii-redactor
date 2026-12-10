# Architecture

PII Redactor separates deterministic detection, API authorization, temporary storage, and n8n integration. The API does not call the language model; the workflow operator controls what the model sees.

```mermaid
flowchart LR
    Input[Input] --> Redact[n8n: Redact]
    Redact -->|Only maskedText| Model[External LLM]
    Redact -->|requestId outside the prompt| Restore[n8n: Restore]
    Model -->|Model response| Restore
    Restore --> Output[Workflow output]
    Redact <-->|Original text / masked response| API[Express API]
    Restore <-->|Model response and requestId / restored text| API
    API --> Engine[Detection and substitution]
    API --> Store[(Redis: temporary tenant-scoped state)]
```

## Components

| Component | Responsibility |
|---|---|
| [`src/redact.js`](../src/redact.js) and [`src/detectors/`](../src/detectors/) | Detect structured entities, resolve overlapping spans, generate placeholders, and restore exact known tokens. The engine does not depend on HTTP or Redis. |
| [`src/api/`](../src/api/) | Exposes `POST /v1/redact`, `POST /v1/restore`, `/live`, and `/health`. It authenticates API keys, derives tenant identity, validates input, and applies per-process rate limits. |
| [`src/store/`](../src/store/) | Redis stores tenant-scoped mappings and Redact idempotency records with TTLs. The in-memory test store is not a production fallback. |
| [`nodes/`](../nodes/) and [`credentials/`](../credentials/) | The npm package integrates Redact and Restore into n8n. It does not ship the API. |
| [`compose.yaml`](../compose.yaml) and [`deploy/`](../deploy/) | Compose publishes the API on host loopback and keeps Redis on an internal network. A host reverse proxy can terminate HTTPS. |

## Data flow and failure semantics

- The API returns `maskedText`, `requestId`, and metadata. It keeps the placeholder mapping in Redis, outside the workflow payload. The n8n operator must send only `maskedText` to the LLM; execution history can still contain original or restored text.
- Redact accepts an optional `x-idempotency-key`. A replay returns the cached response while its record is valid; its `expiresIn` remains the original TTL, not a countdown. Restore consumption also removes the associated idempotency record.
- Restore validates the text before consuming the mapping and uses an atomic Redis operation to consume it at most once. Unknown or altered placeholders remain literal. Duplicate known placeholders are rejected before consumption. A valid request without known placeholders can still consume the mapping. If the response is lost after consumption, there is no Restore replay.
- The default TTL is 15 minutes. Compose disables persistence; restarting Redis loses pending mappings and cached replies. Masking does not remove all inference or reidentification risks, and restoring a value does not authorize any downstream action.
