// app.js — Watermark Manager (CommonJS)
// Wersje sprawdzone: jimp 0.16.1, inquirer 8.2.5

const path = require('path');
const fs = require('fs');
const Jimp = require('jimp');          // UWAGA: używamy 0.16.1
const inquirer = require('inquirer');  // UWAGA: używamy 8.2.5

// === Helpery ===

// "plik.ext" -> "plik-with-watermark.ext"
function prepareOutputFilename(inputPath) {
  const { name, ext, dir } = path.parse(inputPath);
  return path.join(dir || '.', `${name}-with-watermark${ext}`);
}

// jeśli user poda tylko nazwę, szukamy w ./img
function prepareInputPath(name) {
  return path.isAbsolute(name) ? name : path.join('img', name);
}

// weryfikacja istnienia pliku
function fileExistsOrThrow(p) {
  if (!fs.existsSync(p)) throw new Error(`Brak pliku: ${p}`);
  return p;
}

// Pozycjonowanie z marginesem (9 punktów + środek)
// position: 'center' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
function getPositionCoords(imgW, imgH, boxW, boxH, position = 'center', margin = 16) {
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  let x = 0, y = 0;

  switch (position) {
    case 'top-left':
      x = margin;
      y = margin;
      break;
    case 'top-right':
      x = imgW - boxW - margin;
      y = margin;
      break;
    case 'bottom-left':
      x = margin;
      y = imgH - boxH - margin;
      break;
    case 'bottom-right':
      x = imgW - boxW - margin;
      y = imgH - boxH - margin;
      break;
    case 'center':
    default:
      x = Math.round((imgW - boxW) / 2);
      y = Math.round((imgH - boxH) / 2);
      break;
  }

  x = clamp(x, 0, Math.max(0, imgW - boxW));
  y = clamp(y, 0, Math.max(0, imgH - boxH));
  return { x, y };
}

// === Watermark: TEKST ===
// fontSize: 8 | 16 | 32 | 64 | 128
// color: 'WHITE' | 'BLACK'
async function addTextWatermarkToImage(inputPath, outputPath, text, opts = {}) {
  const {
    fontSize = 64,
    color = 'WHITE',
    opacity = 0.6,          // 0..1
    position = 'center',
    margin = 16
  } = opts;

  const image = await Jimp.read(inputPath);

  const fontConst = Jimp[`FONT_SANS_${fontSize}_${color}`]; // np. FONT_SANS_64_WHITE
  if (!fontConst) {
    throw new Error(`Nieprawidłowy font: FONT_SANS_${fontSize}_${color}`);
  }
  const loadedFont = await Jimp.loadFont(fontConst);

  const textWidth  = Jimp.measureText(loadedFont, text);
  const textHeight = Jimp.measureTextHeight(loadedFont, text, image.bitmap.width);

  const { x, y } = getPositionCoords(
    image.bitmap.width,
    image.bitmap.height,
    textWidth,
    textHeight,
    position,
    Number(margin) || 0
  );

  const layer = new Jimp(image.bitmap.width, image.bitmap.height, 0x00000000);
  layer.print(loadedFont, x, y, text).opacity(Math.max(0, Math.min(1, Number(opacity) || 0.6)));

  image.composite(layer, 0, 0);
  await image.writeAsync(outputPath);
  return outputPath;
}

// === Watermark: OBRAZEK (logo) ===
async function addImageWatermarkToImage(inputPath, outputPath, watermarkPath, opts = {}) {
  const {
    opacity = 0.6,          // 0..1
    scaleRelative = 0.2,    // ułamek szerokości tła (np. 0.2 = 20%)
    position = 'center',
    margin = 16
  } = opts;

  const image = await Jimp.read(inputPath);
  const watermark = await Jimp.read(watermarkPath);

  const targetWidth = Math.round(image.bitmap.width * Math.max(0.01, Math.min(1, Number(scaleRelative) || 0.2)));
  watermark.resize(targetWidth, Jimp.AUTO).opacity(Math.max(0, Math.min(1, Number(opacity) || 0.6)));

  const { x, y } = getPositionCoords(
    image.bitmap.width,
    image.bitmap.height,
    watermark.bitmap.width,
    watermark.bitmap.height,
    position,
    Number(margin) || 0
  );

  image.composite(watermark, x, y);
  await image.writeAsync(outputPath);
  return outputPath;
}

// === CLI ===
async function startApp() {
  try {
    const { ready } = await inquirer.prompt([
      { type: 'confirm', name: 'ready', message: 'Startujemy watermark manager?', default: true }
    ]);
    if (!ready) return;

    // Plik wejściowy
    const { inputName } = await inquirer.prompt([
      { type: 'input', name: 'inputName', message: 'Nazwa pliku wejściowego (z img/):', default: 'test.png' }
    ]);
    const inputPath = fileExistsOrThrow(prepareInputPath(inputName));

    // Typ watermarka
    const { kind } = await inquirer.prompt([
      { type: 'list', name: 'kind', message: 'Jaki watermark chcesz dodać?', choices: ['Tekst', 'Obrazek (logo)'] }
    ]);

    const outputPath = prepareOutputFilename(inputPath);

    if (kind === 'Tekst') {
      const answers = await inquirer.prompt([
        { type: 'input',  name: 'text',     message: 'Treść napisu:', default: '© Piaskraft' },
        { type: 'list',   name: 'fontSize', message: 'Rozmiar czcionki:', choices: [8,16,32,64,128], default: 64 },
        { type: 'list',   name: 'color',    message: 'Kolor czcionki:', choices: ['WHITE','BLACK'], default: 'WHITE' },
        { type: 'list',   name: 'position', message: 'Pozycja:', choices: ['center','top-left','top-right','bottom-left','bottom-right'], default: 'bottom-right' },
        { type: 'number', name: 'margin',   message: 'Margines (px):', default: 24 },
        { type: 'number', name: 'opacity',  message: 'Przezroczystość (0..1):', default: 0.5 }
      ]);

      await addTextWatermarkToImage(inputPath, outputPath, answers.text, {
        fontSize: answers.fontSize,
        color: answers.color,
        position: answers.position,
        margin: Number(answers.margin) || 0,
        opacity: Math.max(0, Math.min(1, Number(answers.opacity) || 0.5))
      });

      console.log('✔ Zapisano:', outputPath);

    } else {
      const answers = await inquirer.prompt([
        { type: 'input',  name: 'wmName',   message: 'Nazwa pliku logo (z img/):', default: 'logo.png' },
        { type: 'list',   name: 'position', message: 'Pozycja:', choices: ['center','top-left','top-right','bottom-left','bottom-right'], default: 'bottom-right' },
        { type: 'number', name: 'margin',   message: 'Margines (px):', default: 24 },
        { type: 'number', name: 'scale',    message: 'Szerokość logo względem tła (0.05..0.5):', default: 0.2 },
        { type: 'number', name: 'opacity',  message: 'Przezroczystość logo (0..1):', default: 0.6 }
      ]);

      const watermarkPath = fileExistsOrThrow(prepareInputPath(answers.wmName));

      await addImageWatermarkToImage(inputPath, outputPath, watermarkPath, {
        position: answers.position,
        margin: Number(answers.margin) || 0,
        scaleRelative: Math.max(0.05, Math.min(0.5, Number(answers.scale) || 0.2)),
        opacity: Math.max(0, Math.min(1, Number(answers.opacity) || 0.6))
      });

      console.log('✔ Zapisano:', outputPath);
    }
  } catch (e) {
    console.error('Błąd:', e.message);
    process.exitCode = 1;
  }
}

startApp();
