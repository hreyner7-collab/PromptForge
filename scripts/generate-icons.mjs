import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const t = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
  return Buffer.concat([len, t, data, crc])
}

function makePng(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1))
  const rCorner = size * 0.22
  const cx = size / 2
  const cy = size / 2

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1)
    raw[rowStart] = 0
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4
      // Signed distance to rounded square
      const dx = Math.abs(x - cx + 0.5) - (size / 2 - rCorner)
      const dy = Math.abs(y - cy + 0.5) - (size / 2 - rCorner)
      const dist =
        Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
        Math.min(Math.max(dx, dy), 0) -
        rCorner

      if (dist > 1) {
        raw[px] = 0
        raw[px + 1] = 0
        raw[px + 2] = 0
        raw[px + 3] = 0
        continue
      }

      const edgeAlpha = dist > 0 ? Math.max(0, 1 - dist) : 1
      const t = (x + y) / (size * 2)
      // Deep obsidian -> electric violet -> cyan gradient
      let r = Math.round(24 + t * 54)
      let g = Math.round(18 + t * 34)
      let b = Math.round(52 + t * 128)

      // Glowing inner rim
      if (dist > -size * 0.045) {
        r = Math.min(255, r + 60)
        g = Math.min(255, g + 80)
        b = Math.min(255, b + 110)
      }

      // Crisp 4-point AI spark in the center
      const nx = (x - cx) / (size * 0.34)
      const ny = (y - cy) / (size * 0.34)
      const spark = Math.pow(Math.abs(nx), 0.58) + Math.pow(Math.abs(ny), 0.58)
      if (spark < 1.0) {
        const glow = Math.min(1, (1.0 - spark) * 3.5)
        const sr = Math.round(165 + (1 - t) * 90)
        const sg = Math.round(230 + t * 25)
        const sb = 255
        r = Math.round(r * (1 - glow) + sr * glow)
        g = Math.round(g * (1 - glow) + sg * glow)
        b = Math.round(b * (1 - glow) + sb * glow)
      }

      // Secondary small spark top-right
      const sx = (x - size * 0.72) / (size * 0.1)
      const sy = (y - size * 0.27) / (size * 0.1)
      const s2 = Math.pow(Math.abs(sx), 0.65) + Math.pow(Math.abs(sy), 0.65)
      if (s2 < 1.0) {
        const glow = Math.min(1, (1.0 - s2) * 3.0)
        r = Math.round(r * (1 - glow) + 110 * glow)
        g = Math.round(g * (1 - glow) + 245 * glow)
        b = Math.round(b * (1 - glow) + 255 * glow)
      }

      raw[px] = r
      raw[px + 1] = g
      raw[px + 2] = b
      raw[px + 3] = Math.round(255 * edgeAlpha)
    }
  }

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

function makeIco(pngBuffers) {
  const count = pngBuffers.length
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(count, 4)

  let offset = 6 + count * 16
  const entries = []
  for (const { size, buf } of pngBuffers) {
    const entry = Buffer.alloc(16)
    entry[0] = size >= 256 ? 0 : size
    entry[1] = size >= 256 ? 0 : size
    entry[2] = 0
    entry[3] = 0
    entry.writeUInt16LE(1, 4)
    entry.writeUInt16LE(32, 6)
    entry.writeUInt32LE(buf.length, 8)
    entry.writeUInt32LE(offset, 12)
    entries.push(entry)
    offset += buf.length
  }
  return Buffer.concat([header, ...entries, ...pngBuffers.map((p) => p.buf)])
}

const outDir = path.resolve('build')
fs.mkdirSync(outDir, { recursive: true })

const png256 = makePng(256)
const png64 = makePng(64)
const png32 = makePng(32)
const png16 = makePng(16)

fs.writeFileSync(path.join(outDir, 'icon.png'), png256)
fs.writeFileSync(
  path.join(outDir, 'icon.ico'),
  makeIco([
    { size: 16, buf: png16 },
    { size: 32, buf: png32 },
    { size: 64, buf: png64 },
    { size: 256, buf: png256 },
  ]),
)
console.log('Generated build/icon.png and build/icon.ico')
