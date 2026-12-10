# Limitations

- Detection is best effort and can miss personal data or mask harmless text. The synthetic corpus does not establish accuracy on real data.
- Names, postal addresses, and organizations are not currently detected. National identifiers require explicit context, and local phone detection depends on `phoneCountry`.
- Restore replaces only exact known placeholders and rejects duplicated restorable placeholders. Mappings expire and can be consumed only once; no Restore replay is available after consumption.
- Redis is ephemeral in the supplied Compose setup. A Redis restart loses pending mappings. Rate limiting is per process; horizontal scaling is outside the scope of this beta.
- The API receives original text. n8n can retain original and restored text in execution history. Send only `maskedText` to the model and configure history retention appropriately.
- Remaining context can still identify a person. Masking is not anonymization, a compliance guarantee, or a way to validate the model's output or authorize downstream actions.
