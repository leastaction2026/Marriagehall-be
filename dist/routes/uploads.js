"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const cloudinary_1 = require("cloudinary");
const auth_1 = require("../middleware/auth");
const permissions_1 = require("../lib/permissions");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
cloudinary_1.v2.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});
const upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
            cb(new Error('Only image files (JPG, PNG, WebP) are allowed'));
            return;
        }
        cb(null, true);
    },
});
router.post('/image', (0, auth_1.requirePermission)(permissions_1.PERMISSIONS.HALLS_MANAGE), upload.single('image'), async (req, res, next) => {
    try {
        if (!req.file) {
            res.status(400).json({ error: 'Please select an image file to upload' });
            return;
        }
        if (!process.env.CLOUDINARY_CLOUD_NAME ||
            !process.env.CLOUDINARY_API_KEY ||
            !process.env.CLOUDINARY_API_SECRET) {
            res.status(500).json({ error: 'Cloudinary credentials are not configured' });
            return;
        }
        const result = await new Promise((resolve, reject) => {
            const stream = cloudinary_1.v2.uploader.upload_stream({
                folder: 'utsav-grand-crm/halls',
                resource_type: 'image',
            }, (err, uploaded) => {
                if (err || !uploaded) {
                    reject(err || new Error('Cloudinary upload failed'));
                    return;
                }
                resolve({
                    secure_url: uploaded.secure_url,
                    public_id: uploaded.public_id,
                });
            });
            stream.end(req.file.buffer);
        });
        res.status(201).json({
            url: result.secure_url,
            publicId: result.public_id,
        });
    }
    catch (err) {
        next(err);
    }
});
exports.default = router;
