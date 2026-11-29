const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const srcPath = 'C:/Users/areff/.gemini/antigravity/brain/7bfb32b1-22a9-458e-b5f6-97cdc999ad27/.user_uploaded/media_1795954407654_bd0dea27.jpg';
const outDir = 'd:/dev-project/bibi-store/public/icons';

async function processIcons() {
  const meta = await sharp(srcPath).metadata();
  console.log('Source:', meta.width, meta.height);

  const bgColor = { r: 250, g: 247, b: 238, alpha: 1 };
  const size = Math.min(meta.width, meta.height);

  // Extract center square
  const squareBuffer = await sharp(srcPath)
    .extract({
      left: Math.floor((meta.width - size) / 2),
      top: Math.floor((meta.height - size) / 2),
      width: size,
      height: size
    })
    .toBuffer();

  // 1. Full-frame 512x512
  await sharp(squareBuffer)
    .resize(512, 512, { fit: 'cover' })
    .png({ quality: 100 })
    .toFile(path.join(outDir, 'bibi-ultra-512-v5.png'));
  console.log('Created bibi-ultra-512-v5.png');

  // 2. Full-frame 192x192
  await sharp(squareBuffer)
    .resize(192, 192, { fit: 'cover' })
    .png({ quality: 100 })
    .toFile(path.join(outDir, 'bibi-ultra-192-v5.png'));
  console.log('Created bibi-ultra-192-v5.png');

  // 3. Apple Touch Icon 180x180
  await sharp(squareBuffer)
    .resize(180, 180, { fit: 'cover' })
    .png({ quality: 100 })
    .toFile(path.join(outDir, 'apple-touch-icon-v5.png'));
  await sharp(squareBuffer)
    .resize(180, 180, { fit: 'cover' })
    .png({ quality: 100 })
    .toFile('d:/dev-project/bibi-store/public/apple-touch-icon.png');
  console.log('Created apple-touch-icon-v5.png');

  // 4. Favicon 48x48
  await sharp(squareBuffer)
    .resize(48, 48, { fit: 'cover' })
    .png({ quality: 100 })
    .toFile('d:/dev-project/bibi-store/public/favicon.png');
  console.log('Created favicon.png');

  // 5. Maskable Icon 512x512 (Safe-zone 80% with full bleed background)
  const maskableInner = await sharp(squareBuffer)
    .resize(430, 430, { fit: 'contain', background: bgColor })
    .toBuffer();

  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: bgColor
    }
  })
    .composite([{ input: maskableInner, gravity: 'center' }])
    .png({ quality: 100 })
    .toFile(path.join(outDir, 'maskable-icon-512-v5.png'));
  console.log('Created maskable-icon-512-v5.png');
}

processIcons().catch(console.error);
