/* LosSoulx FlowPad — a plain .zip of files, for backups that hold your beats and takes.
 *
 * Stored, not compressed (audio is compressed already), with UTF-8 names: any unzip tool opens it.
 * Built one file at a time from Blobs, so a phone never holds every recording in memory at once;
 * read back the same way, by slicing the file. No DOM — it runs under the unit tests too.
 */
(() => {
  'use strict';
  /** @type {any} */
  const FP = (window.FP = window.FP || {});

  const TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(bytes, crc = 0) {
    let c = ~crc >>> 0;
    for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return ~c >>> 0;
  }

  const enc = new TextEncoder(), dec = new TextDecoder();
  /** The DOS date and time zip wants. */
  function dosTime(d) {
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    };
  }

  /**
   * entries: [{ name, data: Blob | string }] → a .zip Blob. onProgress(done, total) after each file.
   */
  async function build(entries, onProgress) {
    const parts = [], central = [], { time, date } = dosTime(new Date());
    let offset = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const blob = typeof e.data === 'string' ? new Blob([enc.encode(e.data)]) : e.data;
      const bytes = new Uint8Array(await blob.arrayBuffer()); // one file at a time: its checksum, then let it go
      const crc = crc32(bytes), size = bytes.length, name = enc.encode(e.name);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true); head.setUint16(8, 0, true);
      head.setUint16(10, time, true); head.setUint16(12, date, true); head.setUint32(14, crc, true);
      head.setUint32(18, size, true); head.setUint32(22, size, true); head.setUint16(26, name.length, true); head.setUint16(28, 0, true);
      parts.push(head, name, blob);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, 0, true);
      cd.setUint16(12, time, true); cd.setUint16(14, date, true); cd.setUint32(16, crc, true); cd.setUint32(20, size, true); cd.setUint32(24, size, true);
      cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
      central.push(cd, name);
      offset += 30 + name.length + size;
      if (onProgress) onProgress(i + 1, entries.length);
    }
    const cdSize = central.reduce((n, x) => n + x.byteLength, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, end], { type: 'application/zip' });
  }

  /** A .zip Blob → Map of name → Blob (slices of the file, not copies). Stored files only. */
  async function read(zip) {
    const tailLen = Math.min(zip.size, 22 + 65535);
    const tail = new DataView(await zip.slice(zip.size - tailLen).arrayBuffer());
    let e = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('not a zip');
    const count = tail.getUint16(e + 10, true), cdSize = tail.getUint32(e + 12, true), cdOff = tail.getUint32(e + 16, true);
    const cd = new DataView(await zip.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const out = new Map();
    for (let i = 0, p = 0; i < count; i++) {
      if (cd.getUint32(p, true) !== 0x02014b50) throw new Error('broken zip');
      const method = cd.getUint16(p + 10, true), size = cd.getUint32(p + 20, true);
      const nameLen = cd.getUint16(p + 28, true), extraLen = cd.getUint16(p + 30, true), commentLen = cd.getUint16(p + 32, true);
      const local = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
      p += 46 + nameLen + extraLen + commentLen;
      if (method !== 0) continue; // compressed by some other tool: not ours to read
      const lh = new DataView(await zip.slice(local, local + 30).arrayBuffer());
      const start = local + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      out.set(name, zip.slice(start, start + size));
    }
    return out;
  }

  FP.zip = { build, read, crc32 };
})();
