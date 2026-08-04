'use strict';

function normalizeBaseUrl(value) {
  let url;
  try {
    url = new URL(String(value));
  } catch {
    throw new Error('PII Redactor Base URL is invalid');
  }

  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localHosts.has(url.hostname))) {
    throw new Error('PII Redactor requires HTTPS except on localhost');
  }
  if (url.username || url.password) throw new Error('PII Redactor Base URL must not contain credentials');
  if (url.search || url.hash) throw new Error('PII Redactor Base URL must not contain a query or fragment');
  return url.toString().replace(/\/$/, '');
}

class PiiRedactor {
  constructor() {
    this.description = {
      displayName: 'PII Redactor',
      name: 'piiRedactor',
      icon: 'file:pii-redactor-logo.svg',
      group: ['transform'],
      version: 1,
      subtitle: '={{$parameter.operation}}',
      description: 'Redact or restore PII around an LLM call',
      defaults: { name: 'PII Redactor' },
      inputs: ['main'],
      outputs: ['main'],
      credentials: [{ name: 'piiRedactorApi', required: true }],
      properties: [
        {
          displayName: 'Operation',
          name: 'operation',
          type: 'options',
          options: [
            {
              name: 'Redact',
              value: 'redact',
              description: 'Replace detected PII with placeholders',
            },
            {
              name: 'Restore',
              value: 'restore',
              description: 'Restore placeholders after the LLM call',
            },
          ],
          default: 'redact',
        },
        {
          displayName: 'Text',
          name: 'text',
          type: 'string',
          typeOptions: { rows: 5 },
          default: '={{$json.text}}',
          required: true,
        },
        {
          displayName: 'Request ID',
          name: 'requestId',
          type: 'string',
          default: '={{$json.requestId}}',
          required: true,
          displayOptions: {
            show: {
              operation: ['restore'],
            },
          },
        },
        {
          displayName: 'Default Phone Country',
          name: 'phoneCountry',
          type: 'string',
          default: 'US',
          required: true,
          description: 'ISO 3166-1 alpha-2 country used for local phone numbers',
          displayOptions: {
            show: {
              operation: ['redact'],
            },
          },
        },
        {
          displayName: 'Idempotency Key',
          name: 'idempotencyKey',
          type: 'string',
          default: '',
          description: 'Optional stable key for safe Redact retries',
          displayOptions: {
            show: {
              operation: ['redact'],
            },
          },
        },
      ],
    };
  }

  async execute() {
    const items = this.getInputData();
    const credentials = await this.getCredentials('piiRedactorApi');
    const output = [];

    const baseUrl = normalizeBaseUrl(credentials.baseUrl);

    for (let index = 0; index < items.length; index++) {
      let operation;

      try {
        operation = this.getNodeParameter('operation', index);
        const text = this.getNodeParameter('text', index);

        const body =
          operation === 'restore'
            ? {
                text,
                requestId: this.getNodeParameter('requestId', index),
              }
            : {
                text,
                phoneCountry: this.getNodeParameter(
                  'phoneCountry',
                  index,
                  'US',
                ),
              };

        const headers = {};

        if (operation === 'redact') {
          const idempotencyKey = this.getNodeParameter(
            'idempotencyKey',
            index,
            '',
          );

          if (idempotencyKey) {
            headers['x-idempotency-key'] = idempotencyKey;
          }
        }

        const response =
          await this.helpers.httpRequestWithAuthentication.call(
            this,
            'piiRedactorApi',
            {
              method: 'POST',
              url: `${baseUrl}/v1/${operation}`,
              headers,
              body,
              json: true,
              disableFollowRedirect: true,
            },
          );

        if (operation === 'redact') {
          output.push({
            json: {
              requestId: response.requestId,
              maskedText: response.maskedText,
              entitiesFound: response.entitiesFound,
              phoneCountry: response.phoneCountry,
              expiresIn: response.expiresIn,
            },
            pairedItem: {
              item: index,
            },
          });

          continue;
        }

        output.push({
          json: {
            requestId: response.requestId,
            restoredText: response.restoredText,
          },
          pairedItem: {
            item: index,
          },
        });
      } catch (error) {
        if (!this.continueOnFail()) {
          throw error;
        }

        const statusCode = Number(error?.statusCode || error?.httpCode);
        const errorOutput = {
          error: 'PII Redactor request failed',
          operation: operation || 'unknown',
        };
        if (Number.isInteger(statusCode)) errorOutput.statusCode = statusCode;

        output.push({
          json: errorOutput,
          pairedItem: {
            item: index,
          },
        });
      }
    }

    return [output];
  }
}

module.exports = { PiiRedactor, normalizeBaseUrl };
