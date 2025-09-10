const express = require('express');
const router = express.Router();
const queueService = require('../services/queue');
const socketService = require('../services/socket');
const { authenticateApiKey, createRateLimit } = require('../middleware/security');
const logger = require('../utils/logger');

// Apply API key authentication and rate limiting to all API routes
router.use(authenticateApiKey);
router.use(createRateLimit());

// Submit a job
router.post('/jobs', async (req, res) => {
  try {
    const { queueName, jobName, data, options = {} } = req.body;

    if (!queueName || !jobName) {
      return res.status(400).json({
        error: 'Missing required fields',
        message: 'queueName and jobName are required'
      });
    }

    const job = await queueService.addJob(queueName, jobName, data, options);

    res.status(201).json({
      success: true,
      message: 'Job submitted successfully',
      job: {
        id: job.id,
        name: job.name,
        queue: queueName,
        status: 'waiting',
        submittedAt: new Date().toISOString()
      }
    });
  } catch (error) {
    logger.error('Error submitting job:', error);
    res.status(500).json({
      error: 'Failed to submit job',
      message: error.message
    });
  }
});

// Get job status
router.get('/jobs/:jobId/status', async (req, res) => {
  try {
    const { jobId } = req.params;
    const { queueName } = req.query;

    if (!queueName) {
      return res.status(400).json({
        error: 'Missing queue name',
        message: 'queueName query parameter is required'
      });
    }

    const queue = await queueService.getQueue(queueName);
    if (!queue) {
      return res.status(404).json({
        error: 'Queue not found',
        message: `Queue '${queueName}' does not exist`
      });
    }

    const job = await queue.getJob(jobId);
    if (!job) {
      return res.status(404).json({
        error: 'Job not found',
        message: `Job '${jobId}' not found in queue '${queueName}'`
      });
    }

    const jobState = await job.getState();
    const progress = job.progress;

    res.json({
      success: true,
      job: {
        id: job.id,
        name: job.name,
        queue: queueName,
        status: jobState,
        progress,
        data: job.data,
        createdAt: new Date(job.timestamp).toISOString(),
        processedOn: job.processedOn ? new Date(job.processedOn).toISOString() : null,
        finishedOn: job.finishedOn ? new Date(job.finishedOn).toISOString() : null
      }
    });
  } catch (error) {
    logger.error('Error getting job status:', error);
    res.status(500).json({
      error: 'Failed to get job status',
      message: error.message
    });
  }
});

// Get queue status
router.get('/queues/:queueName/status', async (req, res) => {
  try {
    const { queueName } = req.params;
    const status = await queueService.getQueueStatus(queueName);
    
    res.json({
      success: true,
      queue: status
    });
  } catch (error) {
    logger.error('Error getting queue status:', error);
    res.status(500).json({
      error: 'Failed to get queue status',
      message: error.message
    });
  }
});

// Get all queues status
router.get('/queues/status', async (req, res) => {
  try {
    const statuses = await queueService.getAllQueuesStatus();
    
    res.json({
      success: true,
      queues: statuses,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error getting queues status:', error);
    res.status(500).json({
      error: 'Failed to get queues status',
      message: error.message
    });
  }
});

// Broadcast message via Socket.io
router.post('/broadcast', async (req, res) => {
  try {
    const { event, data, room, userId } = req.body;

    if (!event) {
      return res.status(400).json({
        error: 'Missing event name',
        message: 'event field is required'
      });
    }

    if (userId) {
      socketService.sendToUser(userId, event, data);
    } else if (room) {
      socketService.sendToRoom(room, event, data);
    } else {
      socketService.broadcast(event, data);
    }

    res.json({
      success: true,
      message: 'Message broadcasted successfully',
      event,
      target: userId ? `user:${userId}` : room || 'all',
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    logger.error('Error broadcasting message:', error);
    res.status(500).json({
      error: 'Failed to broadcast message',
      message: error.message
    });
  }
});

// Server statistics
router.get('/stats', async (req, res) => {
  try {
    const socketStats = socketService.getStats();
    const queueStats = await queueService.getAllQueuesStatus();

    res.json({
      success: true,
      stats: {
        server: {
          uptime: process.uptime(),
          memory: process.memoryUsage(),
          platform: process.platform,
          nodeVersion: process.version
        },
        sockets: socketStats,
        queues: queueStats,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    logger.error('Error getting stats:', error);
    res.status(500).json({
      error: 'Failed to get stats',
      message: error.message
    });
  }
});

module.exports = router;