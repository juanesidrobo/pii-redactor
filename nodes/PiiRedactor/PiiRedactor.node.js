'use strict';

class PiiRedactor {
  constructor() {
    this.description = {
      displayName: 'PII Redactor',
      name: 'piiRedactor',
      icon: 'fa:user-shield',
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

    const baseUrl = String(credentials.baseUrl).replace(/\/$/, '');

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

        output.push({
          json: {
            error: error instanceof Error
              ? error.message
              : 'Unknown PII Redactor error',
            operation: operation || 'unknown',
          },
          pairedItem: {
            item: index,
          },
        });
      }
    }

    return [output];
  }
}

module.exports = { PiiRedactor };