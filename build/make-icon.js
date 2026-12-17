'use strict';

/**
 * 用纯 Node 生成一个 256x256 的 PNG 应用图标（无需安装图像处理库）。
 * 图案：蓝色圆角方块 + 白色勾选标记，代表「清单 + 完成」。
 */

const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const SIZE = 256;
const buf = Buffer.alloc(SIZE * SIZE * 4, 0);

function setPixel(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
  const i = (y * SIZE + x) * 4;
  buf[i] = r;
  buf[i + 1] = g;
  buf[i + 2] = b;
  buf[i + 3] = a;
}

// 圆角矩形填充
function roundRect(x0, y0, x1, y1, radius, color) {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      let inside = true;
      const cx = Math.min(Math.max(x, x0 + radius), x1 - radius);
      const cy = Math.min(Math.max(y, y0 + radius), y1 - radius);
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy > radius * radius) inside = false;
      if (inside) setPixel(x, y, ...color);
    }
  }
}

// 粗线段（用圆形笔刷，避免锯齿过于明显）
function thickLine(x0, y0, x1, y1, width, color) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  const r = width / 2;
  for (let s = 0; s <= steps; s++) {
    const t = steps === 0 ? 0 : s / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) {
      for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
        if (dx * dx + dy * dy <= r * r) setPixel(Math.round(x) + dx, Math.round(y) + dy, ...color);
      }
    }
  }
}

// ---- CRC32（PNG 校验需要）----
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

// ---- 绘制图标 ----
roundRect(8, 8, 248, 248, 56, [37, 99, 235]);       // 蓝色圆角底
// 三条列表横线
thickLine(70, 178, 186, 178, 14, [255, 255, 255]);
thickLine(70, 208, 150, 208, 14, [255, 255, 255]);
// 勾选标记
thickLine(60, 108, 96, 144, 20, [255, 255, 255]);
thickLine(96, 144, 176, 66, 20, [255, 255, 255]);

// ---- 组装 PNG ----
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (SIZE * 4 + 1);
  raw[rowStart] = 0; // 过滤器：None
  buf.copy(raw, rowStart + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;  // 位深
ihdr[9] = 6;  // RGBA
ihdr[10] = 0; // 压缩
ihdr[11] = 0; // 过滤
ihdr[12] = 0; // 隔行

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

const out = path.join(__dirname, 'icon.png');
fs.writeFileSync(out, png);
console.log('已生成图标:', out, `(${png.length} bytes)`);
