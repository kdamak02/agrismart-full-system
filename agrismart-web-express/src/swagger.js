const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'AgriSmart API',
    version: '1.0.0',
    description: 'Interactive API documentation for the AgriSmart Express backend.',
  },
  servers: [
    { url: 'http://localhost:5000', description: 'Local development' },
  ],
  tags: [
    { name: 'Health' },
    { name: 'Auth' },
    { name: 'Farms' },
    { name: 'Irrigation' },
    { name: 'Crops' },
    { name: 'Weather' },
    { name: 'Drones' },
    { name: 'Resources' },
    { name: 'Diseases' },
    { name: 'Chat' },
    { name: 'Alerts' },
    { name: 'Dashboard' },
    { name: 'Assistant' },
    { name: 'Hardware' },
    { name: 'Satellite' },
    { name: 'Fertilizer' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          details: {},
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          email: { type: 'string', format: 'email' },
          name: { type: 'string' },
          role: { type: 'string' },
        },
      },
      Farm: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          location: { type: 'string' },
          latitude: { type: 'number', nullable: true },
          longitude: { type: 'number', nullable: true },
          area: { type: 'number' },
          userId: { type: 'string', format: 'uuid' },
        },
      },
      Field: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          area: { type: 'number' },
          soilType: { type: 'string' },
          cropType: { type: 'string', nullable: true },
          polygon: { type: 'array', items: {} },
          farmId: { type: 'string', format: 'uuid' },
        },
      },
      WeatherData: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          farmId: { type: 'string', format: 'uuid' },
          temperature: { type: 'number' },
          humidity: { type: 'number' },
          rainfall: { type: 'number' },
          windSpeed: { type: 'number' },
          uvIndex: { type: 'number', nullable: true },
          condition: { type: 'string' },
          forecast: { type: 'boolean' },
          recordedAt: { type: 'string', format: 'date-time' },
        },
      },
      ResourceUsage: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          farmId: { type: 'string', format: 'uuid' },
          type: { type: 'string' },
          name: { type: 'string' },
          quantity: { type: 'number' },
          unitCost: { type: 'number' },
          totalCost: { type: 'number' },
          appliedDate: { type: 'string', format: 'date-time' },
          notes: { type: 'string', nullable: true },
        },
      },
      ChatMessage: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          userId: { type: 'string', format: 'uuid' },
          role: { type: 'string', enum: ['USER', 'ASSISTANT'] },
          content: { type: 'string' },
          language: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
          ui: { type: 'object', nullable: true },
        },
      },
      AssistantChatRequest: {
        type: 'object',
        required: ['message'],
        properties: {
          message: { type: 'string' },
          language: { type: 'string', example: 'fr' },
        },
      },
      FertilizerRecommendRequest: {
        type: 'object',
        required: ['crop_type', 'region', 'governorate', 'soil_type', 'soil_n', 'soil_p', 'soil_k'],
        properties: {
          crop_type: { type: 'string' },
          region: { type: 'string' },
          governorate: { type: 'string' },
          soil_type: { type: 'string' },
          soil_n: { type: 'number' },
          soil_p: { type: 'number' },
          soil_k: { type: 'number' },
          temperature: { type: 'number' },
          humidity: { type: 'number' },
          moisture: { type: 'number' },
          area_hectares: { type: 'number' },
        },
      },
    },
    responses: {
      Unauthorized: {
        description: 'Authentication required or token invalid.',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
      ServerError: {
        description: 'Unexpected server error.',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/api/health': {
      get: {
        tags: ['Health'],
        security: [],
        summary: 'Health check',
        responses: { 200: { description: 'API is healthy' } },
      },
    },
    '/api/docs.json': {
      get: {
        tags: ['Health'],
        security: [],
        summary: 'OpenAPI JSON document',
        responses: { 200: { description: 'OpenAPI spec' } },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Register a new user',
        requestBody: jsonBody({
          type: 'object',
          required: ['email', 'password', 'name'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string', format: 'password' },
            name: { type: 'string' },
          },
        }),
        responses: basicResponses('User registered and JWT returned'),
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        security: [],
        summary: 'Login and receive JWT',
        requestBody: jsonBody({
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email' },
            password: { type: 'string', format: 'password' },
          },
        }),
        responses: basicResponses('Authenticated user and JWT'),
      },
    },
    '/api/auth/me': getOp('Auth', 'Get current authenticated user', '#/components/schemas/User'),

    '/api/farms': {
      get: getOperation('Farms', 'List farms', { type: 'array', items: { $ref: '#/components/schemas/Farm' } }),
      post: {
        tags: ['Farms'],
        summary: 'Create a farm',
        requestBody: jsonBody({ $ref: '#/components/schemas/Farm' }),
        responses: basicResponses('Created farm'),
      },
    },
    '/api/farms/{id}': {
      get: getOperation('Farms', 'Get farm by ID', { $ref: '#/components/schemas/Farm' }, [pathParam('id')]),
      put: {
        tags: ['Farms'],
        summary: 'Update farm',
        parameters: [pathParam('id')],
        requestBody: jsonBody({ $ref: '#/components/schemas/Farm' }),
        responses: basicResponses('Updated farm'),
      },
    },
    '/api/farms/{id}/fields': {
      post: {
        tags: ['Farms'],
        summary: 'Create a field under a farm',
        parameters: [pathParam('id')],
        requestBody: jsonBody({ $ref: '#/components/schemas/Field' }),
        responses: basicResponses('Created field'),
      },
    },

    '/api/irrigation/zones': {
      get: getOperation('Irrigation', 'List irrigation zones'),
      post: postJsonOperation('Irrigation', 'Create irrigation zone'),
    },
    '/api/irrigation/zones/{id}': {
      get: getOperation('Irrigation', 'Get irrigation zone', null, [pathParam('id')]),
    },
    '/api/irrigation/zones/{id}/toggle': {
      put: putOperation('Irrigation', 'Toggle irrigation zone status', [pathParam('id')]),
    },
    '/api/irrigation/logs': { get: getOperation('Irrigation', 'List irrigation logs') },
    '/api/irrigation/sensors': { get: getOperation('Irrigation', 'List irrigation sensors') },
    '/api/irrigation/schedules': { post: postJsonOperation('Irrigation', 'Create irrigation schedule') },

    '/api/crops/plans': {
      get: getOperation('Crops', 'List crop plans'),
      post: postJsonOperation('Crops', 'Create crop plan'),
    },
    '/api/crops/plans/{id}': { put: putOperation('Crops', 'Update crop plan', [pathParam('id')]) },
    '/api/crops/fields': { get: getOperation('Crops', 'List fields', { type: 'array', items: { $ref: '#/components/schemas/Field' } }) },
    '/api/crops/fields/geojson': { get: getOperation('Crops', 'List fields as GeoJSON') },

    '/api/weather': {
      get: getOperation('Weather', 'List current/live weather records', { type: 'array', items: { $ref: '#/components/schemas/WeatherData' } }, [
        queryParam('farmId', 'string'),
        queryParam('model', 'string'),
      ]),
    },
    '/api/weather/forecast': {
      get: getOperation('Weather', 'List weather forecast records', { type: 'array', items: { $ref: '#/components/schemas/WeatherData' } }, [
        queryParam('farmId', 'string'),
        queryParam('model', 'string'),
      ]),
    },
    '/api/weather/alerts': { get: getOperation('Weather', 'List climate alerts') },
    '/api/weather/models/list': { get: getOperation('Weather', 'List weather model JSON files') },

    '/api/drones/flights': {
      get: getOperation('Drones', 'List drone flights'),
      post: postJsonOperation('Drones', 'Create drone flight'),
    },
    '/api/drones/flights/{id}': { get: getOperation('Drones', 'Get drone flight', null, [pathParam('id')]) },
    '/api/drones/anomalies': { get: getOperation('Drones', 'List drone anomalies') },

    '/api/resources': {
      get: getOperation('Resources', 'List resource usage entries', { type: 'object' }, [
        queryParam('farmId', 'string'),
        queryParam('type', 'string'),
        queryParam('page', 'integer'),
        queryParam('pageSize', 'integer'),
      ]),
      post: {
        tags: ['Resources'],
        summary: 'Create resource usage entry',
        requestBody: jsonBody({ $ref: '#/components/schemas/ResourceUsage' }),
        responses: basicResponses('Created resource entry'),
      },
    },
    '/api/resources/summary': {
      get: getOperation('Resources', 'Get resource cost/quantity summary', null, [queryParam('farmId', 'string')]),
    },

    '/api/diseases': {
      get: getOperation('Diseases', 'List disease detections', null, [queryParam('fieldId', 'string')]),
    },
    '/api/diseases/detect': {
      post: multipartOperation('Diseases', 'Upload image for plant disease detection', {
        image: { type: 'string', format: 'binary' },
        fieldId: { type: 'string' },
      }),
    },
    '/api/diseases/media/{fileName}': {
      get: {
        tags: ['Diseases'],
        security: [],
        summary: 'Serve saved disease image/heatmap media',
        parameters: [pathParam('fileName')],
        responses: { 200: { description: 'Media file' }, 404: { description: 'Not found' } },
      },
    },

    '/api/chat/messages': {
      get: getOperation('Chat', 'List legacy chat messages'),
      delete: deleteOperation('Chat', 'Clear legacy chat messages'),
    },
    '/api/chat/send': {
      post: postJsonOperation('Chat', 'Send legacy chat message'),
    },

    '/api/alerts': { get: getOperation('Alerts', 'List alerts') },
    '/api/alerts/{id}/read': { put: putOperation('Alerts', 'Mark alert as read', [pathParam('id')]) },
    '/api/alerts/read-all': { put: putOperation('Alerts', 'Mark all alerts as read') },

    '/api/dashboard/stats': {
      get: getOperation('Dashboard', 'Get dashboard statistics', null, [
        queryParam('farmId', 'string'),
        queryParam('model', 'string'),
      ]),
    },
    '/api/dashboard/activity': { get: getOperation('Dashboard', 'Get recent dashboard activity') },

    '/api/assistant/chat': {
      post: {
        tags: ['Assistant'],
        summary: 'Send assistant text message with optional visual UI payloads',
        requestBody: jsonBody({ $ref: '#/components/schemas/AssistantChatRequest' }),
        responses: basicResponses('User and assistant messages'),
      },
    },
    '/api/assistant/messages': {
      get: getOperation('Assistant', 'List assistant message history'),
      delete: deleteOperation('Assistant', 'Clear assistant message history'),
    },
    '/api/assistant/stats': { get: getOperation('Assistant', 'Get assistant knowledge base stats') },
    '/api/assistant/heatmap-cache': {
      get: getOperation('Assistant', 'Get cached field heatmap prediction', null, [
        queryParam('fieldId', 'string', true),
        queryParam('mode', 'string'),
      ]),
      post: postJsonOperation('Assistant', 'Persist cached field heatmap prediction'),
    },
    '/api/assistant/cow-video': {
      post: multipartOperation('Assistant', 'Upload cow video for BCS analysis', {
        video: { type: 'string', format: 'binary' },
        message: { type: 'string' },
      }),
    },
    '/api/assistant/cow-video/media/{fileName}': {
      get: {
        tags: ['Assistant'],
        security: [],
        summary: 'Serve annotated cow video media',
        parameters: [pathParam('fileName')],
        responses: { 200: { description: 'Video file' }, 404: { description: 'Not found' } },
      },
    },
    '/api/assistant/plant-image': {
      post: multipartOperation('Assistant', 'Upload plant image for assistant disease analysis', {
        image: { type: 'string', format: 'binary' },
        message: { type: 'string' },
      }),
    },
    '/api/assistant/transcribe': {
      post: multipartOperation('Assistant', 'Transcribe audio to text', {
        audio: { type: 'string', format: 'binary' },
        language: { type: 'string' },
      }),
    },
    '/api/assistant/voice-chat': {
      post: multipartOperation('Assistant', 'Send voice message through assistant pipeline', {
        audio: { type: 'string', format: 'binary' },
        language: { type: 'string' },
      }),
    },
    '/api/assistant/tts': {
      get: getOperation('Assistant', 'Generate text-to-speech audio', null, [
        queryParam('text', 'string', true),
        queryParam('lang', 'string'),
      ]),
      post: postJsonOperation('Assistant', 'Generate text-to-speech audio via POST redirect'),
    },
    '/api/assistant/ocr': {
      post: multipartOperation('Assistant', 'Run OCR over uploaded image/document', {
        image: { type: 'string', format: 'binary' },
        languages: { type: 'string', example: 'ara,fra' },
      }),
    },
    '/api/assistant/ingest': {
      post: multipartOperation('Assistant', 'Ingest document or text into assistant knowledge base', {
        document: { type: 'string', format: 'binary' },
        text: { type: 'string' },
        topic: { type: 'string' },
        lang: { type: 'string' },
      }),
    },
    '/api/assistant/seed-kb': { post: postJsonOperation('Assistant', 'Seed assistant knowledge base') },

    '/api/hardware/status': { get: getOperation('Hardware', 'Get simulation hardware status') },
    '/api/hardware/start': { post: postJsonOperation('Hardware', 'Start hardware simulation') },
    '/api/hardware/stop': { post: postJsonOperation('Hardware', 'Stop hardware simulation') },
    '/api/hardware/events': { get: getOperation('Hardware', 'Stream hardware simulation events') },

    '/api/satellite/fetch': {
      post: {
        tags: ['Satellite'],
        summary: 'Fetch satellite patch for a coordinate/field',
        requestBody: jsonBody({
          type: 'object',
          required: ['latitude', 'longitude'],
          properties: {
            latitude: { type: 'number' },
            longitude: { type: 'number' },
            radius: { type: 'number', default: 1000 },
            fieldId: { type: 'string' },
          },
        }),
        responses: basicResponses('Satellite patch'),
      },
    },
    '/api/satellite/info': { get: getOperation('Satellite', 'Get satellite integration info') },

    '/api/fertilizer/meta': { get: getOperation('Fertilizer', 'Get fertilizer recommendation model metadata') },
    '/api/fertilizer/recommend': {
      post: {
        tags: ['Fertilizer'],
        summary: 'Run fertilizer recommendation',
        requestBody: jsonBody({ $ref: '#/components/schemas/FertilizerRecommendRequest' }),
        responses: basicResponses('Fertilizer recommendation'),
      },
    },
  },
};

function jsonBody(schema) {
  return {
    required: true,
    content: {
      'application/json': { schema },
    },
  };
}

function multipartOperation(tag, summary, properties) {
  return {
    tags: [tag],
    summary,
    requestBody: {
      required: true,
      content: {
        'multipart/form-data': {
          schema: {
            type: 'object',
            properties,
          },
        },
      },
    },
    responses: basicResponses('Request completed'),
  };
}

function pathParam(name) {
  return {
    name,
    in: 'path',
    required: true,
    schema: { type: 'string' },
  };
}

function queryParam(name, type = 'string', required = false) {
  return {
    name,
    in: 'query',
    required,
    schema: { type },
  };
}

function basicResponses(description) {
  return {
    200: { description },
    201: { description },
    400: { description: 'Invalid request', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
    401: { $ref: '#/components/responses/Unauthorized' },
    500: { $ref: '#/components/responses/ServerError' },
  };
}

function getOperation(tag, summary, schema = null, parameters = []) {
  const response = schema
    ? { description: summary, content: { 'application/json': { schema } } }
    : { description: summary };
  return {
    tags: [tag],
    summary,
    parameters,
    responses: {
      200: response,
      401: { $ref: '#/components/responses/Unauthorized' },
      500: { $ref: '#/components/responses/ServerError' },
    },
  };
}

function getOp(tag, summary, schemaRef) {
  return getOperation(tag, summary, { $ref: schemaRef });
}

function postJsonOperation(tag, summary) {
  return {
    tags: [tag],
    summary,
    requestBody: {
      required: false,
      content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } },
    },
    responses: basicResponses('Request completed'),
  };
}

function putOperation(tag, summary, parameters = []) {
  return {
    tags: [tag],
    summary,
    parameters,
    requestBody: {
      required: false,
      content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } },
    },
    responses: basicResponses('Request completed'),
  };
}

function deleteOperation(tag, summary) {
  return {
    tags: [tag],
    summary,
    responses: basicResponses('Deleted'),
  };
}

function swaggerHtml() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>AgriSmart API Docs</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
    <style>
      body { margin: 0; background: #f8fafc; }
      .swagger-ui .topbar { display: none; }
    </style>
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.ui = SwaggerUIBundle({
        url: '/api/docs.json',
        dom_id: '#swagger-ui',
        deepLinking: true,
        persistAuthorization: true,
      });
    </script>
  </body>
</html>`;
}

module.exports = {
  openApiSpec,
  swaggerHtml,
};
