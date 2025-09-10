require('dotenv').config();

const config = {
  // Server Configuration
  server: {
    port: process.env.PORT || 5000,
    host: process.env.HOST || '0.0.0.0',
    env: process.env.NODE_ENV || 'development'
  },

  // Redis Configuration
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || null,
    maxRetriesPerRequest: 3,
    retryDelayOnFailover: 100,
    enableReadyCheck: true,
    maxmemoryPolicy: 'allkeys-lru'
  },

  // JWT Configuration
  jwt: {
    secret: process.env.JWT_SECRET || 'ultra-beast-server-default-secret',
    expiresIn: process.env.JWT_EXPIRE || '24h'
  },

  // File Upload Configuration
  upload: {
    path: process.env.UPLOAD_PATH || './uploads',
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024, // 10MB
    allowedTypes: process.env.ALLOWED_FILE_TYPES ? 
      process.env.ALLOWED_FILE_TYPES.split(',') : 
      ['image/jpeg', 'image/png', 'image/gif', 'application/pdf', 'text/plain']
  },

  // API Rate Limiting
  rateLimit: {
    windowMs: (parseInt(process.env.API_RATE_WINDOW) || 15) * 60 * 1000, // 15 minutes
    max: parseInt(process.env.API_RATE_LIMIT) || 100,
    message: 'Too many requests from this IP, please try again later.'
  },

  // Logging Configuration
  logging: {
    level: process.env.LOG_LEVEL || 'info',
    filePath: process.env.LOG_FILE_PATH || './logs/app.log'
  },

  // CORS Configuration
  cors: {
    origin: process.env.NODE_ENV === 'production' 
      ? ['https://yourdomain.com'] 
      : true,
    credentials: true,
    optionsSuccessStatus: 200
  },

  // Workers Configuration
  workers: {
    concurrency: parseInt(process.env.WORKER_CONCURRENCY) || 5,
    maxJobs: parseInt(process.env.WORKER_MAX_JOBS) || 100,
    backoffSettings: {
      type: 'exponential',
      delay: 2000,
      attempts: 3
    }
  }
};

module.exports = config;