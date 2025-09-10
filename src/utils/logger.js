const pino = require('pino');
const config = require('../config');

const logger = pino({
  level: config.logging.level,
  transport: {
    targets: [
      {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:dd-mm-yyyy HH:MM:ss',
          ignore: 'pid,hostname'
        },
        level: 'info'
      },
      {
        target: 'pino/file',
        options: {
          destination: config.logging.filePath
        },
        level: 'warn'
      }
    ]
  }
});

module.exports = logger;