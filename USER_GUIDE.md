# PII Redactor User Guide for n8n

This guide is for n8n users who install and use the PII Redactor community
node. It explains how to configure the credential, build the workflow, handle
errors, and use the node safely.

## 1. What you need

Before configuring the node, you must have:

- A self-hosted n8n instance that allows community nodes.
- The `n8n-nodes-pii-redactor` package installed.
- The Base URL of your PII Redactor API. Use HTTPS for remote access.
- An API key configured for your tenant on that API.

The npm package does not include the API service. Installing the package alone
is not enough to use Redact or Restore.

If you operate the API, generate and configure a key for each tenant. If
someone else operates it, get the URL and key from that operator. Do not
reuse another tenant's key.

## 2. Install the package

### n8n interface

1. Sign in as the n8n instance owner or an administrator.
2. Open **Settings > Community Nodes**.
3. Select **Install**.
4. Enter `n8n-nodes-pii-redactor@beta` during the beta period.
5. Accept the community node warning.
6. Complete the installation.
7. Restart n8n if **PII Redactor** does not appear in the node selector.

### Manual installation

For queue mode or manual community node installations, install the package in
the n8n nodes directory:

```bash
npm install n8n-nodes-pii-redactor@beta
```

Restart every n8n process that must load the node, including workers in queue
mode.

## 3. Create the credential

In n8n, create a credential of type **PII Redactor API**.

Set:

| Field | Value |
| --- | --- |
| Base URL | The URL of the API reachable from the n8n runtime |
| API Key | The key configured for your tenant |

Requirements:

- Remote URLs must use HTTPS. HTTP is supported only on loopback. An n8n
  container's loopback is not the Docker host's loopback.
- Do not add `/v1/redact` or `/v1/restore` to the Base URL.
- Do not add query parameters, fragments, usernames, or passwords to the URL.
- Store the key only in the n8n credential. Do not place it in node fields,
  workflow JSON, code nodes, environment output, screenshots, or logs.

Example Base URL format:

```text
https://the-api.example.com
```

## 4. Recommended workflow

```text
Webhook
  -> PII Redactor: Redact
  -> LLM
  -> PII Redactor: Restore
  -> Respond to Webhook
```

Use synthetic data when building and testing the workflow.

## 5. Configure Redact

Add a **PII Redactor** node before the LLM and configure:

| Parameter | Purpose |
| --- | --- |
| Operation | Select `Redact` |
| Text | The original text that may contain supported PII |
| Default Phone Country | ISO 3166-1 alpha-2 country for local phone numbers |
| Credential | Your `PII Redactor API` credential |

### Text expression

Select the exact string field from the previous node. Common examples include:

```text
{{$json.text}}
{{$json.body.text}}
```

Do not use `JSON.stringify()` around a string expression. Doing so adds JSON
quotes and escapes that become part of the text.

### Phone country

Use a two-letter country code such as:

```text
US
CO
GB
ES
```

The setting is used only to interpret local phone formats. Numbers beginning
with `+` use their international calling code.

If local phones are not detected or are interpreted for the wrong country,
verify this setting first.

### Idempotency key

The idempotency key is optional. Use it when n8n may retry Redact after a
temporary failure.

A suitable value is a stable execution or correlation identifier that does not
contain PII. It must contain 1-128 letters, numbers, `.`, `_`, `:` or `-`.

Do not reuse the same idempotency key with different text or a different phone
country.

## 6. Understand the Redact output

Example:

```json
{
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "maskedText": "Contact {{EMAIL_1}} at {{PHONE_1}}",
  "entitiesFound": {
    "EMAIL": 1,
    "PHONE": 1
  },
  "phoneCountry": "US",
  "expiresIn": 900
}
```

Fields:

| Field | Meaning |
| --- | --- |
| `requestId` | Identifier required by Restore |
| `maskedText` | The only version of the user text that should be sent to the LLM |
| `entitiesFound` | Counts by detected PII type, without detected values |
| `phoneCountry` | Country used for local phone parsing |
| `expiresIn` | Original mapping lifetime in seconds, not time remaining on replay |

The API never returns the PII mapping to n8n.

## 7. Send data to the LLM safely

Configure the LLM user message with:

```text
{{$json.maskedText}}
```

Never use the original webhook body, original `text`, or another upstream field
that still contains the unmasked input.

Recommended system instruction:

```text
The text may contain privacy placeholders such as {{EMAIL_1}} or {{PHONE_1}}.
Preserve every placeholder exactly. Do not translate, rename, split, combine,
duplicate, or invent placeholders.
```

Review all optional LLM fields, tools, memory, tracing, prompts, and logging.
None of them should receive the original text.

## 8. Preserve requestId

Restore requires the `requestId` produced by the matching Redact operation.
Some LLM nodes replace their input JSON with a new output structure, so do not
assume `requestId` will remain available automatically.

Use one of these approaches:

- Preserve `requestId` explicitly with an Edit Fields node.
- Merge the Redact metadata with the LLM response.
- Reference the Redact node directly with an n8n expression.

Example direct-reference expression, adjusting the node name if necessary:

```text
{{$('PII Redactor - Redact').item.json.requestId}}
```

Inspect a synthetic execution and confirm that the value belongs to the same
item and Redact operation.

## 9. Configure Restore

Add a second **PII Redactor** node after the LLM and configure:

| Parameter | Purpose |
| --- | --- |
| Operation | Select `Restore` |
| Text | The textual response produced by the LLM |
| Request ID | The `requestId` returned by the matching Redact operation |
| Credential | The same client credential used for Redact |

Example text expressions depend on the LLM node and may include:

```text
{{$json.text}}
{{$json.output}}
{{$json.message.content}}
```

Use the field that contains the actual response string, not the complete LLM
response object.

Restore output:

```json
{
  "requestId": "550e8400-e29b-41d4-a716-446655440000",
  "restoredText": "Contact user@example.com at +1 415 555 0132"
}
```

Return only `restoredText` and other fields required by your application. Do not
return credentials, internal configuration, or complete execution data.

## 10. Mapping lifetime and one-time Restore

The default mapping lifetime is 900 seconds. `expiresIn` reports the original
TTL. An idempotent replay can return the same value even when less time remains.

Rules:

- Run Restore before the mapping expires.
- A successful Restore consumes the mapping.
- A second Restore with the same `requestId` returns `404`.
- A mapping lost because of service maintenance cannot be reconstructed.
- If Restore returns `404`, restart the complete cycle from Redact.

Do not blindly retry Restore after a timeout. The first request may have
succeeded and consumed the mapping even if n8n did not receive the response.

## 11. Placeholder behavior

- Exact known placeholders are restored.
- Modified placeholders remain unchanged.
- Missing placeholders are allowed. Even if no known placeholders are present,
  Restore can consume the mapping without restoring a value.
- Duplicated restorable placeholders are rejected before the mapping is
  consumed.
- Unknown placeholders are not replaced with PII.

If the LLM modifies or duplicates placeholders, discard that LLM response and
restart the workflow cycle from Redact when necessary.

## 12. Error handling

| HTTP | Meaning | Recommended action |
| ---: | --- | --- |
| 400 | Invalid input, country, request ID, or duplicated placeholder | Correct the workflow input; do not retry unchanged data |
| 401 | Missing, invalid, or revoked API key | Check the n8n credential and API configuration |
| 404 | Mapping expired, consumed, unavailable, or owned by another credential | Restart the complete cycle from Redact |
| 409 | Idempotency key conflict or request still in progress | Retry only an in-progress Redact with the same key and payload. Use a different key for a deliberately different operation. |
| 413 | Payload exceeds the service limit | Reduce the input size |
| 429 | Client rate limit reached | Retry with exponential backoff and jitter |
| 500 | Internal service error | Check API logs privately; do not automatically replay Restore. |
| 503 | Readiness check failed | Check Redis availability and the API configuration. |

For `continueOnFail`, the node returns a sanitized error output. Do not treat
that output as a successful Redact or Restore result.

## 13. Supported data and limitations

### Supported

- Standard email addresses with ASCII local parts and valid public domains.
- International and valid local phone numbers, including extensions.
- Credit card numbers with 13-19 digits and a valid Luhn checksum.
- IPv4 and IPv6 addresses, including private, special, and CIDR forms.
- IBAN values with valid structure and checksum.
- Contextual national identifiers for Argentina, Australia, Brazil, Canada,
  Chile, China, Colombia, France, Germany, India, Italy, Japan, Mexico, Poland,
  South Africa, Spain, the United Kingdom, and the United States.

### Not currently supported

- Personal names.
- Postal addresses.
- Organization names.
- OCR or document extraction.
- SMTPUTF8 email local parts.
- Guaranteed detection of all possible PII formats.

### Important limitations

- Detection is best effort and can produce false positives or false negatives.
- A checksum validates format plausibility, not whether a value exists or
  belongs to a specific person.
- National identifiers require explicit contextual words.
- Local phone results depend on the selected country.
- Results on synthetic tests do not guarantee identical accuracy on real data.

## 14. n8n execution privacy

PII Redactor protects the text sent to the LLM, but n8n receives the original
input before Redact and may retain it in execution history.

The n8n instance owner should review:

- Credential encryption.
- Successful execution retention.
- Failed execution retention.
- Execution pruning.
- Error workflows.
- Manual execution history.
- External logging, tracing, and APM integrations.

Avoid saving complete workflow inputs or restored responses when they are not
required for operations or support.

## 15. Troubleshooting

### The node does not appear

- Confirm the package appears under **Settings > Community Nodes**.
- Restart n8n.
- In queue mode, install and restart the package on every required process.
- Confirm the n8n runtime uses a Node.js version supported by the package.

### The credential returns unauthorized

- Confirm the Base URL points to your API and the key is configured for your tenant.
- Remove spaces or line breaks accidentally added around the key.
- Confirm the key has not been rotated or revoked.
- Never post the key in a support request.

### The LLM sees quoted or escaped text

Pass the string field directly. Do not call `JSON.stringify()` around the n8n
expression.

### A local phone number is not masked

Set **Default Phone Country** to the country where that local number format is
valid. Use the international `+` form when possible.

### Restore returns 404

The mapping expired, was consumed, was removed during maintenance, or belongs
to a different client credential. Restart from Redact.

### Placeholders remain in the final response

Confirm that:

- The LLM preserved their exact spelling and braces.
- Restore received the LLM response as a string.
- Restore received the matching `requestId`.
- The mapping had not expired.

## 16. Safe support requests

Do not send real PII, API keys, complete request bodies, mapping contents, or
full execution logs.

Provide:

- Node package version.
- Operation: Redact or Restore.
- HTTP status or sanitized node error.
- Entity type and country.
- A synthetic or manually anonymized example.
- Expected and actual behavior.
- `requestId` only when requested and only if your support policy permits it.

Safe example:

```text
Package version: 0.4.0-beta.1
Operation: Redact
Country: CO
Synthetic text: "Call [CO_LOCAL_PHONE]"
Expected: PHONE placeholder
Actual: No entity detected
```

Support contact: `idrobo.developer@gmail.com`
