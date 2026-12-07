import { Router } from 'express';
import multer from 'multer';
import { v2 as cloudinary } from 'cloudinary';
import { authenticate, requirePermission } from '../middleware/auth';
import { PERMISSIONS } from '../lib/permissions';

const router = Router();
router.use(authenticate);

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      cb(new Error('Only image files (JPG, PNG, WebP) are allowed'));
      return;
    }
    cb(null, true);
  },
});

router.post(
  '/image',
  requirePermission(PERMISSIONS.HALLS_MANAGE),
  upload.single('image'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please select an image file to upload' });
        return;
      }

      if (
        !process.env.CLOUDINARY_CLOUD_NAME ||
        !process.env.CLOUDINARY_API_KEY ||
        !process.env.CLOUDINARY_API_SECRET
      ) {
        res.status(500).json({ error: 'Cloudinary credentials are not configured' });
        return;
      }

      const result = await new Promise<{ secure_url: string; public_id: string }>(
        (resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: 'utsav-grand-crm/halls',
              resource_type: 'image',
            },
            (err, uploaded) => {
              if (err || !uploaded) {
                reject(err || new Error('Cloudinary upload failed'));
                return;
              }
              resolve({
                secure_url: uploaded.secure_url,
                public_id: uploaded.public_id,
              });
            }
          );
          stream.end(req.file!.buffer);
        }
      );

      res.status(201).json({
        url: result.secure_url,
        publicId: result.public_id,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
