const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const router = express.Router();
const config = require('../config');
const queueService = require('../services/queue');
const { authenticateApiKey, createRateLimit } = require('../middleware/security');
const logger = require('../utils/logger');

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.upload.path);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}-${file.originalname}`;
    cb(null, uniqueName);
  }
});

const fileFilter = (req, file, cb) => {
  if (config.upload.allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`File type ${file.mimetype} not allowed`), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: config.upload.maxFileSize
  }
});

// Apply middleware
router.use(authenticateApiKey);
router.use(createRateLimit(15 * 60 * 1000, 20)); // 20 uploads per 15 minutes

// Single file upload
router.post('/single', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'No file uploaded',
        message: 'Please select a file to upload'
      });
    }

    const fileInfo = {
      id: uuidv4(),
      originalName: req.file.originalname,
      filename: req.file.filename,
      mimetype: req.file.mimetype,
      size: req.file.size,
      path: req.file.path,
      uploadedAt: new Date().toISOString()
    };

    // Determine processing type based on mimetype
    let processingType = 'generic';
    if (req.file.mimetype.startsWith('image/')) {
      processingType = 'image';
    } else if (req.file.mimetype === 'application/pdf') {
      processingType = 'pdf';
    } else if (req.file.originalname.toLowerCase().endsWith('.gcode')) {
      processingType = 'gcode';
    }

    // Queue file for processing if requested
    if (req.body.process === 'true') {
      const job = await queueService.addJob('file-processing', 'process-file', {
        fileName: fileInfo.originalName,
        filePath: fileInfo.path,
        processingType,
        fileId: fileInfo.id
      });

      fileInfo.jobId = job.id;
      fileInfo.processingStatus = 'queued';
    }

    logger.info(`File uploaded: ${fileInfo.originalName} (${fileInfo.size} bytes)`);

    res.status(201).json({
      success: true,
      message: 'File uploaded successfully',
      file: fileInfo
    });
  } catch (error) {
    logger.error('File upload error:', error);
    res.status(500).json({
      error: 'Upload failed',
      message: error.message
    });
  }
});

// Multiple files upload
router.post('/multiple', upload.array('files', 10), async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({
        error: 'No files uploaded',
        message: 'Please select files to upload'
      });
    }

    const uploadedFiles = [];
    const jobs = [];

    for (const file of req.files) {
      const fileInfo = {
        id: uuidv4(),
        originalName: file.originalname,
        filename: file.filename,
        mimetype: file.mimetype,
        size: file.size,
        path: file.path,
        uploadedAt: new Date().toISOString()
      };

      uploadedFiles.push(fileInfo);

      // Queue for processing if requested
      if (req.body.process === 'true') {
        let processingType = 'generic';
        if (file.mimetype.startsWith('image/')) {
          processingType = 'image';
        } else if (file.mimetype === 'application/pdf') {
          processingType = 'pdf';
        } else if (file.originalname.toLowerCase().endsWith('.gcode')) {
          processingType = 'gcode';
        }

        const job = await queueService.addJob('file-processing', 'process-file', {
          fileName: fileInfo.originalName,
          filePath: fileInfo.path,
          processingType,
          fileId: fileInfo.id
        });

        jobs.push({
          fileId: fileInfo.id,
          jobId: job.id
        });
      }
    }

    logger.info(`${uploadedFiles.length} files uploaded successfully`);

    res.status(201).json({
      success: true,
      message: `${uploadedFiles.length} files uploaded successfully`,
      files: uploadedFiles,
      jobs: jobs.length > 0 ? jobs : undefined
    });
  } catch (error) {
    logger.error('Multiple file upload error:', error);
    res.status(500).json({
      error: 'Upload failed',
      message: error.message
    });
  }
});

// Error handling middleware
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'File too large',
        message: `Maximum file size is ${config.upload.maxFileSize / 1024 / 1024}MB`
      });
    }
    if (error.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({
        error: 'Too many files',
        message: 'Maximum 10 files allowed per upload'
      });
    }
  }

  if (error.message.includes('not allowed')) {
    return res.status(400).json({
      error: 'Invalid file type',
      message: error.message,
      allowedTypes: config.upload.allowedTypes
    });
  }

  res.status(500).json({
    error: 'Upload error',
    message: error.message
  });
});

module.exports = router;