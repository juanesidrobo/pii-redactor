# PII Redactor

PII Redactor is an MIT-licensed, self-hosted API and n8n community node for reducing the exposure of structured personal data in AI workflows. It replaces supported values with placeholders before an LLM call and can restore those values afterward using a temporary, tenant-scoped mapping.

**Example:** `Contact demo@example.com` → `Contact {{EMAIL_1}}` → the workflow sends the masked text to the model → Restore can substitute the original email in the model's response.

## Get started

1. Clone the [source repository](https://github.com/juanesidrobo/pii-redactor) and [run the API and Redis with Docker Compose](https://github.com/juanesidrobo/pii-redactor/blob/master/QUICKSTART.md). Try a synthetic Redact/Restore round trip without n8n or an LLM.
2. Install [`n8n-nodes-pii-redactor@beta`](https://www.npmjs.com/package/n8n-nodes-pii-redactor) in **Settings → Community Nodes** on your self-hosted n8n instance.
3. [Configure the workflow](USER_GUIDE.md) using your API URL and key. Send only `maskedText` to the model and keep `requestId` for Restore.

The npm package contains the node and credential definition. The API is built and run separately. The project is in beta; the documented integration targets self-hosted n8n.

## Supported data

- Email addresses, including internationalized domains.
- International and local phone numbers, including extensions.
- Credit card numbers that pass Luhn validation.
- IPv4 and IPv6 addresses, including CIDR notation.
- IBANs and contextual national identifiers for 18 countries.

Detection is best effort. Names, postal addresses, and organizations are outside the current scope. The API receives the original text, and n8n may retain it in execution history. PII Redactor is not an anonymization guarantee or a substitute for access, retention, and review controls.

## Project documentation

| Guide | What it covers |
|---|---|
| [Architecture](https://github.com/juanesidrobo/pii-redactor/blob/master/docs/architecture.md) | Components, data flow, and trust boundaries |
| [Deployment and operations](https://github.com/juanesidrobo/pii-redactor/blob/master/docs/self-hosting.md) | Configuration, HTTPS, health checks, key rotation, and upgrades |
| [API errors](https://github.com/juanesidrobo/pii-redactor/blob/master/ERRORS.md) and [limitations](https://github.com/juanesidrobo/pii-redactor/blob/master/LIMITATIONS.md) | Failure handling and product boundaries |
| [Contributing](https://github.com/juanesidrobo/pii-redactor/blob/master/CONTRIBUTING.md) | Local development, tests, and reporting bugs |
| [Security](https://github.com/juanesidrobo/pii-redactor/blob/master/SECURITY.md) | How to report vulnerabilities privately |
| [Changelog](https://github.com/juanesidrobo/pii-redactor/blob/master/CHANGELOG.md) | Release changes and migration notes |

Licensed under [MIT](LICENSE).
