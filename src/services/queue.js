const { Queue, Worker, QueueEvents } = require('bullmq');
const config = require('../config');
const redisService = require('./redis');
const logger = require('../utils/logger');

class QueueService {
  constructor() {
    this.queues = new Map();
    this.workers = new Map();
    this.queueEvents = new Map();
    this.connection = null;
  }

  async initialize() {
    try {
      await redisService.connect();
      this.connection = {
        host: config.redis.host,
        port: config.redis.port,
        password: config.redis.password
      };

      // Initialize default queues
      await this.createQueue('file-processing');
      await this.createQueue('notifications');
      await this.createQueue('reports');
      await this.createQueue('data-analysis');

      logger.info('Queue service initialized successfully');
      return true;
    } catch (error) {
      logger.error('Failed to initialize queue service:', error);
      throw error;
    }
  }

  async createQueue(queueName) {
    try {
      const queue = new Queue(queueName, {
        connection: this.connection,
        defaultJobOptions: {
          removeOnComplete: 10,
          removeOnFail: 5,
          attempts: config.workers.backoffSettings.attempts,
          backoff: {
            type: config.workers.backoffSettings.type,
            delay: config.workers.backoffSettings.delay
          }
        }
      });

      // Queue events for monitoring
      const queueEvents = new QueueEvents(queueName, {
        connection: this.connection
      });

      queueEvents.on('completed', ({ jobId, returnvalue }) => {
        logger.info(`Job ${jobId} completed in queue ${queueName}`);
      });

      queueEvents.on('failed', ({ jobId, failedReason }) => {
        logger.error(`Job ${jobId} failed in queue ${queueName}: ${failedReason}`);
      });

      queueEvents.on('progress', ({ jobId, data }) => {
        logger.info(`Job ${jobId} progress in queue ${queueName}: ${data}%`);
      });

      this.queues.set(queueName, queue);
      this.queueEvents.set(queueName, queueEvents);

      logger.info(`Queue '${queueName}' created successfully`);
      return queue;
    } catch (error) {
      logger.error(`Failed to create queue '${queueName}':`, error);
      throw error;
    }
  }

  async createWorker(queueName, processor) {
    try {
      const worker = new Worker(queueName, processor, {
        connection: this.connection,
        concurrency: config.workers.concurrency,
        maxJobs: config.workers.maxJobs
      });

      worker.on('completed', (job) => {
        logger.info(`Worker completed job ${job.id} in queue ${queueName}`);
      });

      worker.on('failed', (job, err) => {
        logger.error(`Worker failed job ${job.id} in queue ${queueName}:`, err);
      });

      worker.on('progress', (job, progress) => {
        logger.info(`Worker progress for job ${job.id}: ${progress}%`);
      });

      this.workers.set(queueName, worker);
      logger.info(`Worker for queue '${queueName}' created successfully`);
      return worker;
    } catch (error) {
      logger.error(`Failed to create worker for queue '${queueName}':`, error);
      throw error;
    }
  }

  async addJob(queueName, jobName, data, options = {}) {
    try {
      const queue = this.queues.get(queueName);
      if (!queue) {
        throw new Error(`Queue '${queueName}' not found`);
      }

      const job = await queue.add(jobName, data, {
        priority: options.priority || 0,
        delay: options.delay || 0,
        repeat: options.repeat || null,
        ...options
      });

      logger.info(`Job '${jobName}' added to queue '${queueName}' with ID: ${job.id}`);
      return job;
    } catch (error) {
      logger.error(`Failed to add job to queue '${queueName}':`, error);
      throw error;
    }
  }

  async getQueue(queueName) {
    return this.queues.get(queueName);
  }

  async getQueueStatus(queueName) {
    try {
      const queue = this.queues.get(queueName);
      if (!queue) {
        throw new Error(`Queue '${queueName}' not found`);
      }

      const waiting = await queue.getWaiting();
      const active = await queue.getActive();
      const completed = await queue.getCompleted();
      const failed = await queue.getFailed();

      return {
        queueName,
        counts: {
          waiting: waiting.length,
          active: active.length,
          completed: completed.length,
          failed: failed.length
        },
        health: 'healthy'
      };
    } catch (error) {
      logger.error(`Failed to get queue status for '${queueName}':`, error);
      return {
        queueName,
        health: 'unhealthy',
        error: error.message
      };
    }
  }

  async getAllQueuesStatus() {
    const statuses = [];
    for (const queueName of this.queues.keys()) {
      const status = await this.getQueueStatus(queueName);
      statuses.push(status);
    }
    return statuses;
  }

  async closeAll() {
    try {
      // Close all workers
      for (const [queueName, worker] of this.workers) {
        await worker.close();
        logger.info(`Worker for queue '${queueName}' closed`);
      }

      // Close all queue events
      for (const [queueName, queueEvents] of this.queueEvents) {
        await queueEvents.close();
        logger.info(`Queue events for '${queueName}' closed`);
      }

      // Close all queues
      for (const [queueName, queue] of this.queues) {
        await queue.close();
        logger.info(`Queue '${queueName}' closed`);
      }

      this.queues.clear();
      this.workers.clear();
      this.queueEvents.clear();

      logger.info('All queues and workers closed successfully');
    } catch (error) {
      logger.error('Error closing queues and workers:', error);
      throw error;
    }
  }
}

module.exports = new QueueService();