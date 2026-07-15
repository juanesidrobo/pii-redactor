'use strict';

class PiiRedactorApi {
  constructor() {
    this.name = 'piiRedactorApi';
    this.displayName = 'PII Redactor API';
    this.properties = [
      {
        displayName: 'Base URL',
        name: 'baseUrl',
        type: 'string',
        default: 'http://localhost:3000',
        required: true,
      },
      {
        displayName: 'API Key',
        name: 'apiKey',
        type: 'string',
        typeOptions: { password: true },
        default: '',
        required: true,
      },
    ];
    this.authenticate = {
      type: 'generic',
      properties: {
        headers: { 'x-api-key': '={{$credentials.apiKey}}' },
      },
    };
  }
}

module.exports = { PiiRedactorApi };
