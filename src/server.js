const express = require('express');
const http = require('http');
const compression = require('compression');
const config = require('./config');
const logger = require('./utils/logger');
const { securityHeaders, cors, speedLimiter } = require('./middleware/security');
const redisService = require('./services/redis');
const queueService = require('./services/queue');
const socketService = require('./services/socket');
const {
  fileProcessor,
  notificationProcessor,
  reportProcessor,
  dataAnalysisProcessor
} = require('./workers/processors');

// Import routes
const healthRoutes = require('./routes/health');
const apiRoutes = require('./routes/api');
const uploadRoutes = require('./routes/upload');

// Swagger
const swaggerUi = require('swagger-ui-express');
const swaggerSpecs = require('./config/swagger');

class UltraBeastServer {
  constructor() {
    this.app = express();
    this.server = null;
    this.isShuttingDown = false;
  }

  async initialize() {
    try {
      // Initialize services
      await this.initializeServices();
      
      // Setup middleware
      this.setupMiddleware();
      
      // Setup routes
      this.setupRoutes();
      
      // Setup error handling
      this.setupErrorHandling();
      
      // Create HTTP server
      this.server = http.createServer(this.app);
      
      // Initialize Socket.io
      socketService.initialize(this.server);
      
      // Setup workers
      await this.setupWorkers();
      
      logger.info('Ultra Beast Server initialized successfully');
      return true;
    } catch (error) {
      logger.error('Failed to initialize server:', error);
      throw error;
    }
  }

  async initializeServices() {
    logger.info('Initializing services...');
    
    // Initialize Redis
    await redisService.connect();
    
    // Initialize Queue Service
    await queueService.initialize();
    
    logger.info('All services initialized successfully');
  }

  setupMiddleware() {
    logger.info('Setting up middleware...');
    
    // Security and performance middleware
    this.app.use(securityHeaders);
    this.app.use(cors);
    this.app.use(compression());
    this.app.use(speedLimiter);
    
    // Body parsing middleware
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));
    
    // Request logging middleware
    this.app.use((req, res, next) => {
      const start = Date.now();
      res.on('finish', () => {
        const duration = Date.now() - start;
        logger.info(`${req.method} ${req.originalUrl} - ${res.statusCode} - ${duration}ms`);
      });
      next();
    });
    
    // Static files
    this.app.use('/uploads', express.static('uploads'));
    this.app.use('/public', express.static('public'));
  }

  setupRoutes() {
    logger.info('Setting up routes...');
    
    // API Documentation
    this.app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpecs));
    
    // API routes
    this.app.use('/health', healthRoutes);
    this.app.use('/api/v1', apiRoutes);
    this.app.use('/api/v1/upload', uploadRoutes);
    
    // Root endpoint
    this.app.get('/', (req, res) => {
      res.json({
        name: 'Ultra Free Beast Server',
        version: '1.0.0',
        description: 'Lightweight, fast, and powerful Node.js server',
        status: 'running',
        timestamp: new Date().toISOString(),
        features: [
          'Express.js Framework',
          'Redis Cloud Integration',
          'BullMQ Job Processing',
          'Socket.io Real-time Communication',
          'File Upload with Multer',
          'Security with Helmet & CORS',
          'API Rate Limiting',
          'Health Monitoring',
          'Swagger Documentation',
          'Professional Logging'
        ],
        endpoints: {
          health: '/health',
          api: '/api/v1',
          upload: '/api/v1/upload',
          docs: '/docs'
        }
      });
    });
    
    // 404 handler
    this.app.use('*', (req, res) => {
      res.status(404).json({
        error: 'Endpoint not found',
        message: `The endpoint ${req.originalUrl} does not exist`,
        timestamp: new Date().toISOString()
      });
    });
  }

  setupErrorHandling() {
    // Global error handler
    this.app.use((error, req, res, next) => {
      logger.error('Unhandled error:', error);
      
      if (res.headersSent) {
        return next(error);
      }
      
      const statusCode = error.statusCode || 500;
      const message = error.message || 'Internal Server Error';
      
      res.status(statusCode).json({
        error: 'Server Error',
        message,
        timestamp: new Date().toISOString(),
        ...(config.server.env === 'development' && { stack: error.stack })
      });
    });
  }

  async setupWorkers() {
    logger.info('Setting up workers...');
    
    // Create workers for different queues
    await queueService.createWorker('file-processing', fileProcessor);
    await queueService.createWorker('notifications', notificationProcessor);
    await queueService.createWorker('reports', reportProcessor);
    await queueService.createWorker('data-analysis', dataAnalysisProcessor);
    
    logger.info('All workers created successfully');
  }

  async start() {
    try {
      await this.initialize();
      
      this.server.listen(config.server.port, config.server.host, () => {
        logger.info(`🦾 Ultra Beast Server is running!`);
        logger.info(`🚀 Server: http://${config.server.host}:${config.server.port}`);
        logger.info(`🏥 Health: http://${config.server.host}:${config.server.port}/health`);
        logger.info(`📡 API: http://${config.server.host}:${config.server.port}/api/v1`);
        logger.info(`📁 Upload: http://${config.server.host}:${config.server.port}/api/v1/upload`);
        logger.info(`🔌 Socket.io: WebSocket + SSE support enabled`);
        logger.info(`⚡ Environment: ${config.server.env}`);
        logger.info(`💪 Ready to handle heavy workloads!`);
      });

      // Setup graceful shutdown
      this.setupGracefulShutdown();
      
    } catch (error) {
      logger.error('Failed to start server:', error);
      process.exit(1);
    }
  }

  setupGracefulShutdown() {
    const shutdown = async (signal) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;
      
      logger.info(`Received ${signal}, shutting down gracefully...`);
      
      try {
        // Close HTTP server
        if (this.server) {
          this.server.close(() => {
            logger.info('HTTP server closed');
          });
        }
        
        // Close all workers and queues
        await queueService.closeAll();
        
        // Disconnect from Redis
        await redisService.disconnect();
        
        logger.info('Server shutdown completed');
        process.exit(0);
      } catch (error) {
        logger.error('Error during shutdown:', error);
        process.exit(1);
      }
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    
    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception:', error);
      shutdown('uncaughtException');
    });
    
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled rejection at:', promise, 'reason:', reason);
      shutdown('unhandledRejection');
    });
  }
}

// Start the server
const server = new UltraBeastServer();
server.start().catch((error) => {
  logger.error('Failed to start Ultra Beast Server:', error);
  process.exit(1);
});