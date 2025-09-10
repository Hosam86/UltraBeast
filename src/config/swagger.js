const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Ultra Free Beast Server API',
      version: '1.0.0',
      description: 'Lightweight, fast, and powerful Node.js server with Express, Redis, BullMQ, Socket.io, and modular architecture',
      contact: {
        name: 'Ultra Beast Server',
        email: 'support@ultrabeast.dev'
      }
    },
    servers: [
      {
        url: 'http://localhost:5000',
        description: 'Development server'
      }
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'x-api-key'
        },
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT'
        }
      }
    },
    security: [
      {
        ApiKeyAuth: []
      }
    ]
  },
  apis: ['./src/routes/*.js'] // paths to files containing OpenAPI definitions
};

const specs = swaggerJsdoc(options);
module.exports = specs;