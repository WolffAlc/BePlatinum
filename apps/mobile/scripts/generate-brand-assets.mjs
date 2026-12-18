import { Buffer } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../assets/images");

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i];
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 6 });

  return Buffer.concat([
    sig,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function distToPolyBorder(px, py, pts) {
  let minD = Infinity;
  for (let i = 0; i < pts.length; i += 1) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    minD = Math.min(minD, distToSegment(px, py, x1, y1, x2, y2));
  }
  return minD;
}

function renderBrandAsset(size, mode) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = size / 1024;
  const outer = [
    [512, 128],
    [806, 282],
    [806, 616],
    [512, 888],
    [218, 616],
    [218, 282],
  ].map(([x, y]) => [x * scale, y * scale]);

  const inner = [
    [512, 224],
    [694, 340],
    [636, 574],
    [512, 680],
    [388, 574],
    [330, 340],
  ].map(([x, y]) => [x * scale, y * scale]);

  const core = [
    [512, 304],
    [600, 392],
    [512, 534],
    [424, 392],
  ].map(([x, y]) => [x * scale, y * scale]);

  const borderHalf = 14 * scale;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const t = (x + y) / (2 * size);

      if (mode === "background") {
        // Fundo azul-marinho escuro com gradiente sutil
        buf[idx] = Math.round(11 + t * 8);
        buf[idx + 1] = Math.round(15 + t * 12);
        buf[idx + 2] = Math.round(26 + t * 20);
        buf[idx + 3] = 255;
        continue;
      }

      const inOuter = pointInPoly(x, y, outer);
      const borderD = distToPolyBorder(x, y, outer);
      const onBorder = borderD <= borderHalf;
      const inInner = pointInPoly(x, y, inner);
      const inCore = pointInPoly(x, y, core);

      if (mode === "monochrome") {
        if (onBorder || inCore) {
          buf[idx] = 255;
          buf[idx + 1] = 255;
          buf[idx + 2] = 255;
          buf[idx + 3] = 255;
        } else if (inInner) {
          buf[idx] = 255;
          buf[idx + 1] = 255;
          buf[idx + 2] = 255;
          buf[idx + 3] = 150;
        } else {
          buf[idx + 3] = 0;
        }
        continue;
      }

      let r = 11;
      let g = 15;
      let b = 26;
      let a = mode === "foreground" || mode === "splash" ? 0 : 255;

      if (inOuter) {
        r = 23;
        g = 33;
        b = 59;
        a = 255;
      }
      if (inInner) {
        // Gradiente ciano neon -> azul elétrico -> platina
        r = Math.round(0 + t * 168);
        g = Math.round(229 - t * 30);
        b = Math.round(255 - t * 25);
        a = 255;
      }
      if (inCore) {
        r = 240;
        g = 247;
        b = 255;
        a = 255;
      }
      if (onBorder) {
        r = Math.round(0 + t * 46);
        g = Math.round(229 - t * 122);
        b = 255;
        a = 255;
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  return encodePng(size, size, buf);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, "icon.png"), renderBrandAsset(512, "icon"));
fs.writeFileSync(path.join(OUT_DIR, "android-icon-foreground.png"), renderBrandAsset(512, "foreground"));
fs.writeFileSync(path.join(OUT_DIR, "android-icon-background.png"), renderBrandAsset(512, "background"));
fs.writeFileSync(path.join(OUT_DIR, "android-icon-monochrome.png"), renderBrandAsset(512, "monochrome"));
fs.writeFileSync(path.join(OUT_DIR, "splash-icon.png"), renderBrandAsset(256, "splash"));
fs.writeFileSync(path.join(OUT_DIR, "favicon.png"), renderBrandAsset(64, "icon"));
console.log("Generated 6 original BePlatinum PNG assets in", OUT_DIR);
