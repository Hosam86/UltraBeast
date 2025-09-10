const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('../config');
const logger = require('../utils/logger');

class SocketService {
  constructor() {
    this.io = null;
    this.clients = new Map();
  }

  initialize(server) {
    this.io = new Server(server, {
      cors: config.cors,
      pingTimeout: 60000,
      pingInterval: 25000
    });

    this.setupMiddleware();
    this.setupEventHandlers();
    
    logger.info('Socket.io service initialized');
    return this.io;
  }

  setupMiddleware() {
    // Authentication middleware for Socket.io
    this.io.use((socket, next) => {
      const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.split(' ')[1];
      
      if (!token) {
        return next(new Error('Authentication token required'));
      }

      jwt.verify(token, config.jwt.secret, (err, user) => {
        if (err) {
          return next(new Error('Invalid authentication token'));
        }
        socket.user = user;
        next();
      });
    });
  }

  setupEventHandlers() {
    this.io.on('connection', (socket) => {
      const userId = socket.user?.id || socket.id;
      this.clients.set(userId, socket);
      
      logger.info(`Client connected: ${userId}`);

      // Join user to their personal room
      socket.join(`user:${userId}`);

      // Handle client events
      socket.on('subscribe', (data) => {
        this.handleSubscribe(socket, data);
      });

      socket.on('unsubscribe', (data) => {
        this.handleUnsubscribe(socket, data);
      });

      socket.on('message', (data) => {
        this.handleMessage(socket, data);
      });

      socket.on('ping', () => {
        socket.emit('pong', { timestamp: Date.now() });
      });

      socket.on('disconnect', (reason) => {
        this.clients.delete(userId);
        logger.info(`Client disconnected: ${userId}, reason: ${reason}`);
      });

      // Send welcome message
      socket.emit('connected', {
        message: 'Connected to Ultra Beast Server',
        userId,
        timestamp: new Date().toISOString()
      });
    });
  }

  handleSubscribe(socket, data) {
    const { room, type } = data;
    
    if (!room) {
      socket.emit('error', { message: 'Room name required for subscription' });
      return;
    }

    socket.join(room);
    logger.info(`Client ${socket.user?.id || socket.id} subscribed to ${room}`);
    
    socket.emit('subscribed', {
      room,
      type,
      message: `Subscribed to ${room}`,
      timestamp: new Date().toISOString()
    });
  }

  handleUnsubscribe(socket, data) {
    const { room } = data;
    
    if (!room) {
      socket.emit('error', { message: 'Room name required for unsubscription' });
      return;
    }

    socket.leave(room);
    logger.info(`Client ${socket.user?.id || socket.id} unsubscribed from ${room}`);
    
    socket.emit('unsubscribed', {
      room,
      message: `Unsubscribed from ${room}`,
      timestamp: new Date().toISOString()
    });
  }

  handleMessage(socket, data) {
    const { room, message, type = 'message' } = data;
    
    if (room) {
      // Broadcast to room
      socket.to(room).emit('message', {
        from: socket.user?.id || socket.id,
        message,
        type,
        room,
        timestamp: new Date().toISOString()
      });
    } else {
      // Echo back to sender
      socket.emit('message', {
        message: 'Message received',
        original: data,
        timestamp: new Date().toISOString()
      });
    }
  }

  // Broadcast to all connected clients
  broadcast(event, data) {
    this.io.emit(event, {
      ...data,
      timestamp: new Date().toISOString()
    });
  }

  // Send to specific user
  sendToUser(userId, event, data) {
    this.io.to(`user:${userId}`).emit(event, {
      ...data,
      timestamp: new Date().toISOString()
    });
  }

  // Send to specific room
  sendToRoom(room, event, data) {
    this.io.to(room).emit(event, {
      ...data,
      timestamp: new Date().toISOString()
    });
  }

  // Job progress notification
  notifyJobProgress(jobId, progress, userId = null) {
    const data = {
      jobId,
      progress,
      status: 'progress',
      timestamp: new Date().toISOString()
    };

    if (userId) {
      this.sendToUser(userId, 'job:progress', data);
    } else {
      this.sendToRoom(`job:${jobId}`, 'job:progress', data);
    }
  }

  // Job completion notification
  notifyJobComplete(jobId, result, userId = null) {
    const data = {
      jobId,
      result,
      status: 'completed',
      timestamp: new Date().toISOString()
    };

    if (userId) {
      this.sendToUser(userId, 'job:complete', data);
    } else {
      this.sendToRoom(`job:${jobId}`, 'job:complete', data);
    }
  }

  // Job failure notification
  notifyJobFailed(jobId, error, userId = null) {
    const data = {
      jobId,
      error: error.message || error,
      status: 'failed',
      timestamp: new Date().toISOString()
    };

    if (userId) {
      this.sendToUser(userId, 'job:failed', data);
    } else {
      this.sendToRoom(`job:${jobId}`, 'job:failed', data);
    }
  }

  // Get connected clients count
  getConnectedClientsCount() {
    return this.clients.size;
  }

  // Get server stats
  getStats() {
    return {
      connectedClients: this.getConnectedClientsCount(),
      rooms: Array.from(this.io.sockets.adapter.rooms.keys()),
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    };
  }
}

module.exports = new SocketService();