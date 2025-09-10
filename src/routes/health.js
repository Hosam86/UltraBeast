const express = require('express');
const router = express.Router();
const redisService = require('../services/redis');
const queueService = require('../services/queue');
const socketService = require('../services/socket');
const logger = require('../utils/logger');

// Basic health check
router.get('/', async (req, res) => {
  try {
    const startTime = Date.now();
    
    // Check Redis health
    const redisHealth = await redisService.healthCheck();
    
    // Check queue health
    const queueHealth = await queueService.getAllQueuesStatus();
    
    // Check Socket.io stats
    const socketStats = socketService.getStats();
    
    const responseTime = Date.now() - startTime;
    
    const healthStatus = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '1.0.0',
      uptime: process.uptime(),
      responseTime: `${responseTime}ms`,
      environment: process.env.NODE_ENV || 'development',
      services: {
        redis: redisHealth,
        queues: queueHealth,
        sockets: {
          status: 'healthy',
          connectedClients: socketStats.connectedClients,
          rooms: socketStats.rooms.length
        }
      },
      system: {
        memory: process.memoryUsage(),
        cpu: process.cpuUsage(),
        platform: process.platform,
        nodeVersion: process.version
      }
    };

    // Determine overall health
    const isRedisHealthy = redisHealth.status === 'healthy';
    const areQueuesHealthy = queueHealth.every(q => q.health === 'healthy');
    
    if (!isRedisHealthy || !areQueuesHealthy) {
      healthStatus.status = 'degraded';
      res.status(503);
    }

    res.json(healthStatus);
  } catch (error) {
    logger.error('Health check failed:', error);
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Detailed health check
router.get('/detailed', async (req, res) => {
  try {
    const startTime = Date.now();
    
    // More comprehensive checks
    const checks = {
      redis: await redisService.healthCheck(),
      queues: await queueService.getAllQueuesStatus(),
      sockets: socketService.getStats(),
      disk: await getDiskUsage(),
      memory: getMemoryInfo(),
      network: await getNetworkInfo()
    };
    
    const responseTime = Date.now() - startTime;
    
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      responseTime: `${responseTime}ms`,
      checks,
      metadata: {
        hostname: require('os').hostname(),
        platform: process.platform,
        architecture: process.arch,
        nodeVersion: process.version,
        pid: process.pid
      }
    });
  } catch (error) {
    logger.error('Detailed health check failed:', error);
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Readiness check
router.get('/ready', async (req, res) => {
  try {
    // Check if all services are ready
    const redisReady = redisService.isConnected;
    const queuesReady = queueService.queues.size > 0;
    
    const isReady = redisReady && queuesReady;
    
    if (isReady) {
      res.json({
        status: 'ready',
        timestamp: new Date().toISOString(),
        services: {
          redis: redisReady,
          queues: queuesReady
        }
      });
    } else {
      res.status(503).json({
        status: 'not ready',
        timestamp: new Date().toISOString(),
        services: {
          redis: redisReady,
          queues: queuesReady
        }
      });
    }
  } catch (error) {
    logger.error('Readiness check failed:', error);
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Liveness check (simple ping)
router.get('/live', (req, res) => {
  res.json({
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Helper functions
async function getDiskUsage() {
  try {
    const fs = require('fs').promises;
    const stats = await fs.stat('.');
    return {
      status: 'accessible',
      inode: stats.ino
    };
  } catch (error) {
    return {
      status: 'error',
      error: error.message
    };
  }
}

function getMemoryInfo() {
  const usage = process.memoryUsage();
  const total = require('os').totalmem();
  const free = require('os').freemem();
  
  return {
    process: {
      rss: Math.round(usage.rss / 1024 / 1024),
      heapTotal: Math.round(usage.heapTotal / 1024 / 1024),
      heapUsed: Math.round(usage.heapUsed / 1024 / 1024),
      external: Math.round(usage.external / 1024 / 1024)
    },
    system: {
      total: Math.round(total / 1024 / 1024),
      free: Math.round(free / 1024 / 1024),
      used: Math.round((total - free) / 1024 / 1024)
    }
  };
}

async function getNetworkInfo() {
  return {
    interfaces: Object.keys(require('os').networkInterfaces()),
    hostname: require('os').hostname()
  };
}

module.exports = router;