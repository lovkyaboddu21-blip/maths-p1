import { Router } from 'express';
import multer from 'multer';
import {
  healthCheck,
  inspectTensor,
  warpImage,
  convolveImage,
  rectifyImage,
  compressSvdImage,
  colorPcaImage,
  colorTransferImage,
  restoreDocumentWorkflow,
  runPipelineWorkflow,
} from '../controllers/visionController.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
});

router.get('/health', healthCheck);
router.post('/inspect-tensor', upload.single('image'), inspectTensor);
router.post('/warp', upload.single('image'), warpImage);
router.post('/convolve', upload.single('image'), convolveImage);
router.post('/rectify', upload.single('image'), rectifyImage);
router.post('/compress-svd', upload.single('image'), compressSvdImage);
router.post('/color-pca', upload.single('image'), colorPcaImage);
router.post(
  '/color-transfer',
  upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'referenceImage', maxCount: 1 },
  ]),
  colorTransferImage
);
router.post('/workflow/restore-document', upload.single('image'), restoreDocumentWorkflow);
router.post('/workflow/run-pipeline', upload.single('image'), runPipelineWorkflow);

export default router;
