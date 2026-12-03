/**
 * Converte um PNG de origem no .ico multi-resolução do app, sem dependências.
 *
 *   node scripts/make-icon.js [origem.png]
 *
 * Gera build/icon.ico (usado pelo electron-builder no .exe e no instalador) e
 * assets/icon.ico (usado em tempo de execução pela janela e pela bandeja).
 *
 * Por que multi-resolução: o Windows escolhe o tamanho mais próximo para cada
 * contexto — 16px na barra de título, 32px na barra de tarefas, 256px no
 * Alt+Tab e no Menu Iniciar. Um .ico com uma imagem só obriga o Windows a
 * redimensionar na hora, e o resultado em 16px fica borrado.
 */
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const SIZES = [16, 24, 32, 48, 64, 128, 256];

// ---------------------------------------------------------------- decodificação

/** Decodifica um PNG de 8 bits, não entrelaçado, em {width, height, data(RGBA)}. */
function decodePng(buffer) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((b, i) => buffer[i] === b)) {
    throw new Error('arquivo não é um PNG');
  }

  let offset = 8;
  let header = null;
  let palette = null;
  let alphaPalette = null;
  const idat = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        depth: data[8],
        colorType: data[9],
        interlace: data[12],
      };
    } else if (type === 'PLTE') palette = Buffer.from(data);
    else if (type === 'tRNS') alphaPalette = Buffer.from(data);
    else if (type === 'IDAT') idat.push(Buffer.from(data));
    else if (type === 'IEND') break;
  }

  if (!header) throw new Error('PNG sem cabeçalho IHDR');
  if (header.depth !== 8) {
    throw new Error(`profundidade ${header.depth} bits não suportada — use 8 bits por canal`);
  }
  if (header.interlace !== 0) {
    throw new Error('PNG entrelaçado (Adam7) não suportado — salve sem entrelaçamento');
  }

  const channelsByType = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
  const channels = channelsByType[header.colorType];
  if (!channels) throw new Error(`tipo de cor ${header.colorType} não suportado`);
  if (header.colorType === 3 && !palette) throw new Error('PNG indexado sem paleta');

  const raw = zlib.inflateSync(Buffer.concat(idat));
  const { width, height } = header;
  const stride = width * channels;
  const pixels = unfilter(raw, width, height, channels, stride);

  // Normaliza tudo para RGBA
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const src = i * channels;
    const dst = i * 4;
    switch (header.colorType) {
      case 0: // cinza
        rgba[dst] = rgba[dst + 1] = rgba[dst + 2] = pixels[src];
        rgba[dst + 3] = 255;
        break;
      case 2: // RGB
        rgba[dst] = pixels[src];
        rgba[dst + 1] = pixels[src + 1];
        rgba[dst + 2] = pixels[src + 2];
        rgba[dst + 3] = 255;
        break;
      case 3: { // indexado
        const index = pixels[src];
        rgba[dst] = palette[index * 3];
        rgba[dst + 1] = palette[index * 3 + 1];
        rgba[dst + 2] = palette[index * 3 + 2];
        rgba[dst + 3] = alphaPalette?.[index] ?? 255;
        break;
      }
      case 4: // cinza + alfa
        rgba[dst] = rgba[dst + 1] = rgba[dst + 2] = pixels[src];
        rgba[dst + 3] = pixels[src + 1];
        break;
      default: // RGBA
        pixels.copy(rgba, dst, src, src + 4);
    }
  }

  return { width, height, data: rgba };
}

/** Desfaz os filtros por linha do PNG (spec §9). */
function unfilter(raw, width, height, channels, stride) {
  const out = Buffer.alloc(height * stride);
  let pos = 0;

  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const line = raw.subarray(pos, pos + stride);
    pos += stride;

    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;

    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= channels ? prev[x - channels] : 0;
      const value = line[x];

      switch (filter) {
        case 0: cur[x] = value; break;
        case 1: cur[x] = (value + a) & 0xff; break;
        case 2: cur[x] = (value + b) & 0xff; break;
        case 3: cur[x] = (value + ((a + b) >> 1)) & 0xff; break;
        case 4: cur[x] = (value + paeth(a, b, c)) & 0xff; break;
        default: throw new Error(`filtro PNG desconhecido: ${filter}`);
      }
    }
  }

  return out;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

// ---------------------------------------------------------------- redimensionamento

/**
 * Reamostragem com filtro triangular e suporte proporcional à escala.
 *
 * Ao reduzir, o suporte cresce junto com o fator, o que faz cada pixel de
 * destino considerar toda a vizinhança que ele cobre — sem isso os tamanhos
 * pequenos ficam com serrilhado. O alfa entra pré-multiplicado para as bordas
 * transparentes não puxarem cor preta.
 */
function resize(src, targetW, targetH) {
  const { width: sw, height: sh, data } = src;
  const out = Buffer.alloc(targetW * targetH * 4);

  const scaleX = sw / targetW;
  const scaleY = sh / targetH;
  const supportX = Math.max(1, scaleX);
  const supportY = Math.max(1, scaleY);

  for (let y = 0; y < targetH; y++) {
    const centerY = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.ceil(centerY - supportY));
    const y1 = Math.min(sh - 1, Math.floor(centerY + supportY));

    for (let x = 0; x < targetW; x++) {
      const centerX = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.ceil(centerX - supportX));
      const x1 = Math.min(sw - 1, Math.floor(centerX + supportX));

      let r = 0, g = 0, b = 0, a = 0, total = 0;

      for (let sy = y0; sy <= y1; sy++) {
        const wy = Math.max(0, 1 - Math.abs(sy - centerY) / supportY);
        if (wy === 0) continue;

        for (let sx = x0; sx <= x1; sx++) {
          const wx = Math.max(0, 1 - Math.abs(sx - centerX) / supportX);
          if (wx === 0) continue;

          const weight = wx * wy;
          const i = (sy * sw + sx) * 4;
          const alpha = data[i + 3] / 255;

          r += data[i] * alpha * weight;
          g += data[i + 1] * alpha * weight;
          b += data[i + 2] * alpha * weight;
          a += data[i + 3] * weight;
          total += weight;
        }
      }

      const dst = (y * targetW + x) * 4;
      if (total === 0) continue;

      const alpha = a / total;
      const unpremultiply = alpha > 0 ? 255 / alpha : 0;
      out[dst] = clamp((r / total) * unpremultiply);
      out[dst + 1] = clamp((g / total) * unpremultiply);
      out[dst + 2] = clamp((b / total) * unpremultiply);
      out[dst + 3] = clamp(alpha);
    }
  }

  return { width: targetW, height: targetH, data: out };
}

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

// ---------------------------------------------------------------- codificação

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let crc = -1;
  for (const byte of buf) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return crc ^ -1;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

function encodePng({ width, height, data }) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filtro "None"
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Monta o container .ico com um PNG embutido por tamanho (Vista+). */
function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // tipo: ícone
  header.writeUInt16LE(images.length, 4);

  let offset = 6 + images.length * 16;
  const entries = [];
  const blobs = [];

  for (const { size, png } of images) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size; // 0 significa 256
    entry[1] = size >= 256 ? 0 : size;
    entry.writeUInt16LE(1, 4); // planos
    entry.writeUInt16LE(32, 6); // bits por pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    blobs.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...entries, ...blobs]);
}

// ---------------------------------------------------------------- execução

const root = path.join(__dirname, '..');
const source = path.resolve(root, process.argv[2] ?? 'icone.png');

if (!fs.existsSync(source)) {
  console.error(`origem não encontrada: ${source}`);
  process.exit(1);
}

const decoded = decodePng(fs.readFileSync(source));
console.log(`origem: ${path.basename(source)} (${decoded.width}x${decoded.height})`);

if (decoded.width < 256 || decoded.height < 256) {
  console.warn(
    `aviso: origem menor que 256x256 — os tamanhos maiores serão ampliados e\n` +
      `       vão perder nitidez. Para o melhor resultado, forneça um PNG de 256x256 ou maior.`,
  );
}

const images = SIZES.map((size) => ({
  size,
  png: encodePng(resize(decoded, size, size)),
}));

const ico = buildIco(images);

for (const dir of ['build', 'assets']) {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, dir, 'icon.ico'), ico);
}

// PNG de 256 para plataformas que preferem PNG e para pré-visualização.
fs.writeFileSync(
  path.join(root, 'assets', 'icon.png'),
  encodePng(resize(decoded, 256, 256)),
);
fs.writeFileSync(
  path.join(root, 'build', 'icon.png'),
  encodePng(resize(decoded, 256, 256)),
);

console.log(
  `gerado: build/icon.ico e assets/icon.ico (${SIZES.join(', ')}px) — ${(ico.length / 1024).toFixed(1)} KB`,
);
