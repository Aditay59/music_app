// Zero-dependency browser metadata & cover art extractor for MP3 (ID3v2.2/2.3/2.4),
// M4A/MP4 (iTunes atoms), and FLAC (Vorbis comments + PICTURE block).

const TEXT_DECODER_UTF8 = new TextDecoder('utf-8');
const TEXT_DECODER_LATIN1 = new TextDecoder('iso-8859-1');
const TEXT_DECODER_UTF16LE = new TextDecoder('utf-16le');
const TEXT_DECODER_UTF16BE = new TextDecoder('utf-16be');

function readSyncsafe(view, offset) {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function readUint24(view, offset) {
  return (
    (view.getUint8(offset) << 16) |
    (view.getUint8(offset + 1) << 8) |
    view.getUint8(offset + 2)
  );
}

function removeUnsync(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i += 1) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i += 1;
    }
  }
  return new Uint8Array(out);
}

function decodeId3Text(bytes, encoding) {
  if (!bytes || bytes.length === 0) return '';
  let text = '';
  try {
    if (encoding === 1) {
      if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
        text = TEXT_DECODER_UTF16BE.decode(bytes.subarray(2));
      } else if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
        text = TEXT_DECODER_UTF16LE.decode(bytes.subarray(2));
      } else {
        text = TEXT_DECODER_UTF16LE.decode(bytes);
      }
    } else if (encoding === 2) {
      text = TEXT_DECODER_UTF16BE.decode(bytes);
    } else if (encoding === 3) {
      text = TEXT_DECODER_UTF8.decode(bytes);
    } else {
      text = TEXT_DECODER_LATIN1.decode(bytes);
    }
  } catch {
    text = TEXT_DECODER_LATIN1.decode(bytes);
  }
  return text.replace(/\0+$/g, '').trim();
}

function findTerminator(bytes, start, isUtf16) {
  if (isUtf16) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0x00 && bytes[i + 1] === 0x00) return i;
    }
    return -1;
  }
  for (let i = start; i < bytes.length; i += 1) {
    if (bytes[i] === 0x00) return i;
  }
  return -1;
}

function sniffImageMime(bytes, hint = '') {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 3 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return 'image/gif';
  }
  const clean = (hint || '').toLowerCase().trim();
  if (clean === 'image/jpg' || clean === 'jpg' || clean === 'jpeg') return 'image/jpeg';
  if (clean === 'png') return 'image/png';
  if (clean.startsWith('image/')) return clean;
  return 'image/jpeg';
}

function bytesToCover(bytes, mimeHint) {
  if (!bytes || bytes.length < 32) return null;
  const mime = sniffImageMime(bytes, mimeHint);
  const blob = new Blob([bytes], { type: mime });
  return { url: URL.createObjectURL(blob), blob };
}

async function parseId3v2(file) {
  const headBuf = await file.slice(0, 10).arrayBuffer();
  if (headBuf.byteLength < 10) return null;
  const head = new DataView(headBuf);
  if (head.getUint8(0) !== 0x49 || head.getUint8(1) !== 0x44 || head.getUint8(2) !== 0x33) {
    return null;
  }

  const version = head.getUint8(3);
  if (version < 2 || version > 4) return null;
  const flags = head.getUint8(5);
  const unsyncAll = (flags & 0x80) !== 0;
  const hasExtended = (flags & 0x40) !== 0;
  const tagSize = readSyncsafe(head, 6);
  const readSize = Math.min(tagSize, 16 * 1024 * 1024);
  const rawBuf = await file.slice(10, 10 + readSize).arrayBuffer();
  let tagBytes = new Uint8Array(rawBuf);
  if (unsyncAll && version < 4) {
    tagBytes = removeUnsync(tagBytes);
  }
  const view = new DataView(tagBytes.buffer, tagBytes.byteOffset, tagBytes.byteLength);

  let pos = 0;
  if (hasExtended && version >= 3 && tagBytes.length >= 4) {
    if (version === 4) {
      pos += readSyncsafe(view, 0);
    } else {
      pos += 4 + view.getUint32(0, false);
    }
  }

  const meta = { title: '', artist: '', album: '', coverUrl: null, coverBlob: null };
  let fallbackCover = null;

  const parsePicture = (frameData, isV22) => {
    if (frameData.length < 6) return null;
    const enc = frameData[0];
    const isUtf16 = enc === 1 || enc === 2;
    let cursor = 1;
    let mime = '';

    if (isV22) {
      mime = TEXT_DECODER_LATIN1.decode(frameData.subarray(cursor, cursor + 3));
      cursor += 3;
    } else {
      const mimeEnd = findTerminator(frameData, cursor, false);
      if (mimeEnd === -1) return null;
      mime = TEXT_DECODER_LATIN1.decode(frameData.subarray(cursor, mimeEnd));
      cursor = mimeEnd + 1;
    }

    if (cursor >= frameData.length) return null;
    const picType = frameData[cursor];
    cursor += 1;

    const descEnd = findTerminator(frameData, cursor, isUtf16);
    if (descEnd === -1) return null;
    cursor = descEnd + (isUtf16 ? 2 : 1);

    const imgBytes = frameData.subarray(cursor);
    if (imgBytes.length < 32) return null;
    return { picType, mime, imgBytes };
  };

  const frameHeaderSize = version === 2 ? 6 : 10;

  while (pos + frameHeaderSize <= tagBytes.length) {
    const idLen = version === 2 ? 3 : 4;
    const frameId = TEXT_DECODER_LATIN1.decode(tagBytes.subarray(pos, pos + idLen));
    if (!/^[A-Z0-9]{3,4}$/.test(frameId)) break; // hit padding

    let frameSize = 0;
    let formatFlags = 0;
    if (version === 2) {
      frameSize = readUint24(view, pos + 3);
    } else if (version === 4) {
      frameSize = readSyncsafe(view, pos + 4);
      formatFlags = view.getUint8(pos + 9);
    } else {
      frameSize = view.getUint32(pos + 4, false);
      formatFlags = view.getUint8(pos + 9);
    }

    pos += frameHeaderSize;
    if (frameSize <= 0 || pos + frameSize > tagBytes.length) break;

    let frameData = tagBytes.subarray(pos, pos + frameSize);
    pos += frameSize;

    // Handle v2.4 per-frame flags (unsynchronisation / data length indicator).
    // (For v2.2/v2.3, tag-level unsyncAll was already stripped once above.)
    if (version === 4) {
      if ((formatFlags & 0x02) !== 0) {
        frameData = removeUnsync(frameData);
      }
      if ((formatFlags & 0x01) !== 0 && frameData.length > 4) {
        frameData = frameData.subarray(4);
      }
    }

    if (frameData.length === 0) continue;

    if (frameId === 'TIT2' || frameId === 'TT2') {
      meta.title = decodeId3Text(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'TPE1' || frameId === 'TP1') {
      meta.artist = decodeId3Text(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'TALB' || frameId === 'TAL') {
      meta.album = decodeId3Text(frameData.subarray(1), frameData[0]);
    } else if ((frameId === 'APIC' || frameId === 'PIC') && !meta.coverUrl) {
      const parsed = parsePicture(frameData, version === 2);
      if (parsed) {
        if (parsed.picType === 3) {
          const cov = bytesToCover(parsed.imgBytes, parsed.mime);
          if (cov) {
            meta.coverUrl = cov.url;
            meta.coverBlob = cov.blob;
          }
        } else if (!fallbackCover) {
          fallbackCover = parsed;
        }
      }
    }
  }

  if (!meta.coverUrl && fallbackCover) {
    const cov = bytesToCover(fallbackCover.imgBytes, fallbackCover.mime);
    if (cov) {
      meta.coverUrl = cov.url;
      meta.coverBlob = cov.blob;
    }
  }
  return meta;
}

function readAtomType(bytes, offset) {
  return TEXT_DECODER_LATIN1.decode(bytes.subarray(offset, offset + 4));
}

function findChildAtom(bytes, start, end, targetType) {
  let pos = start;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (pos + 8 <= end) {
    let size = view.getUint32(pos, false);
    const type = readAtomType(bytes, pos + 4);
    let headerLen = 8;
    if (size === 1 && pos + 16 <= end) {
      const hi = view.getUint32(pos + 8, false);
      const lo = view.getUint32(pos + 12, false);
      size = hi * 2 ** 32 + lo;
      headerLen = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerLen || pos + size > end) break;
    if (type === targetType) {
      return { start: pos + headerLen, end: pos + size };
    }
    pos += size;
  }
  return null;
}

async function parseMp4(file) {
  const ftypBuf = await file.slice(0, 12).arrayBuffer();
  if (ftypBuf.byteLength < 12) return null;
  const ftypBytes = new Uint8Array(ftypBuf);
  if (readAtomType(ftypBytes, 4) !== 'ftyp') return null;

  // Walk top-level boxes via slice to locate `moov` cleanly (front or end of file).
  let offset = 0;
  let moovRange = null;
  const maxSteps = 200;
  for (let step = 0; step < maxSteps && offset + 8 <= file.size; step += 1) {
    const hdrBuf = await file.slice(offset, offset + 16).arrayBuffer();
    if (hdrBuf.byteLength < 8) break;
    const hdrView = new DataView(hdrBuf);
    const hdrBytes = new Uint8Array(hdrBuf);
    let size = hdrView.getUint32(0, false);
    const type = readAtomType(hdrBytes, 4);
    let headerLen = 8;
    if (size === 1 && hdrBuf.byteLength >= 16) {
      size = hdrView.getUint32(8, false) * 2 ** 32 + hdrView.getUint32(12, false);
      headerLen = 16;
    } else if (size === 0) {
      size = file.size - offset;
    }
    if (size < headerLen) break;
    if (type === 'moov') {
      moovRange = { start: offset + headerLen, size: size - headerLen };
      break;
    }
    offset += size;
  }

  if (!moovRange || moovRange.size > 16 * 1024 * 1024) return null;
  const moovBuf = await file.slice(moovRange.start, moovRange.start + moovRange.size).arrayBuffer();
  const moovBytes = new Uint8Array(moovBuf);

  const udta = findChildAtom(moovBytes, 0, moovBytes.length, 'udta');
  if (!udta) return null;
  const metaAtom = findChildAtom(moovBytes, udta.start, udta.end, 'meta');
  if (!metaAtom || metaAtom.start + 4 >= metaAtom.end) return null;
  const ilst = findChildAtom(moovBytes, metaAtom.start + 4, metaAtom.end, 'ilst');
  if (!ilst) return null;

  const meta = { title: '', artist: '', album: '', coverUrl: null, coverBlob: null };
  const view = new DataView(moovBytes.buffer, moovBytes.byteOffset, moovBytes.byteLength);

  let pos = ilst.start;
  while (pos + 8 <= ilst.end) {
    const size = view.getUint32(pos, false);
    const type = readAtomType(moovBytes, pos + 4);
    if (size < 8 || pos + size > ilst.end) break;
    const dataAtom = findChildAtom(moovBytes, pos + 8, pos + size, 'data');
    if (dataAtom && dataAtom.start + 8 <= dataAtom.end) {
      const dataType = view.getUint32(dataAtom.start, false);
      const payload = moovBytes.subarray(dataAtom.start + 8, dataAtom.end);
      if (type === 'covr' && !meta.coverUrl) {
        const mime = dataType === 14 ? 'image/png' : 'image/jpeg';
        const cov = bytesToCover(payload, mime);
        if (cov) {
          meta.coverUrl = cov.url;
          meta.coverBlob = cov.blob;
        }
      } else if (type === '\xa9nam') {
        meta.title = TEXT_DECODER_UTF8.decode(payload).trim();
      } else if (type === '\xa9ART') {
        meta.artist = TEXT_DECODER_UTF8.decode(payload).trim();
      } else if (type === '\xa9alb') {
        meta.album = TEXT_DECODER_UTF8.decode(payload).trim();
      }
    }
    pos += size;
  }

  return meta;
}

async function parseFlac(file) {
  const sigBuf = await file.slice(0, 4).arrayBuffer();
  if (sigBuf.byteLength < 4) return null;
  const sig = TEXT_DECODER_LATIN1.decode(new Uint8Array(sigBuf));
  if (sig !== 'fLaC') return null;

  const meta = { title: '', artist: '', album: '', coverUrl: null, coverBlob: null };
  let offset = 4;
  let fallbackPic = null;

  for (let i = 0; i < 64 && offset + 4 <= file.size; i += 1) {
    const hdrBuf = await file.slice(offset, offset + 4).arrayBuffer();
    if (hdrBuf.byteLength < 4) break;
    const hdrView = new DataView(hdrBuf);
    const first = hdrView.getUint8(0);
    const isLast = (first & 0x80) !== 0;
    const blockType = first & 0x7f;
    const blockLen = readUint24(hdrView, 1);
    offset += 4;

    if ((blockType === 4 || blockType === 6) && blockLen > 0 && blockLen <= 16 * 1024 * 1024) {
      const blkBuf = await file.slice(offset, offset + blockLen).arrayBuffer();
      const blkBytes = new Uint8Array(blkBuf);
      const blkView = new DataView(blkBuf);

      if (blockType === 4 && blkBytes.length >= 8) {
        let p = 0;
        const vendorLen = blkView.getUint32(p, true);
        p += 4 + vendorLen;
        if (p + 4 <= blkBytes.length) {
          const count = blkView.getUint32(p, true);
          p += 4;
          for (let c = 0; c < count && p + 4 <= blkBytes.length; c += 1) {
            const len = blkView.getUint32(p, true);
            p += 4;
            if (p + len > blkBytes.length) break;
            const entry = TEXT_DECODER_UTF8.decode(blkBytes.subarray(p, p + len));
            p += len;
            const eq = entry.indexOf('=');
            if (eq === -1) continue;
            const key = entry.slice(0, eq).toUpperCase();
            const val = entry.slice(eq + 1).trim();
            if (key === 'TITLE' && !meta.title) meta.title = val;
            else if (key === 'ARTIST' && !meta.artist) meta.artist = val;
            else if (key === 'ALBUM' && !meta.album) meta.album = val;
          }
        }
      } else if (blockType === 6 && blkBytes.length >= 32 && !meta.coverUrl) {
        let p = 0;
        const picType = blkView.getUint32(p, false);
        p += 4;
        const mimeLen = blkView.getUint32(p, false);
        p += 4;
        if (p + mimeLen + 4 <= blkBytes.length) {
          const mime = TEXT_DECODER_LATIN1.decode(blkBytes.subarray(p, p + mimeLen));
          p += mimeLen;
          const descLen = blkView.getUint32(p, false);
          p += 4 + descLen + 16; // skip width, height, depth, colors
          if (p + 4 <= blkBytes.length) {
            const dataLen = blkView.getUint32(p, false);
            p += 4;
            if (dataLen > 0 && p + dataLen <= blkBytes.length) {
              const imgBytes = blkBytes.subarray(p, p + dataLen);
              if (picType === 3) {
                const cov = bytesToCover(imgBytes, mime);
                if (cov) {
                  meta.coverUrl = cov.url;
                  meta.coverBlob = cov.blob;
                }
              } else if (!fallbackPic) {
                fallbackPic = { imgBytes, mime };
              }
            }
          }
        }
      }
    }

    offset += blockLen;
    if (isLast) break;
  }

  if (!meta.coverUrl && fallbackPic) {
    const cov = bytesToCover(fallbackPic.imgBytes, fallbackPic.mime);
    if (cov) {
      meta.coverUrl = cov.url;
      meta.coverBlob = cov.blob;
    }
  }
  return meta;
}

const COVER_NAME_RE = /^(cover|folder|album|front|artwork)\.(jpe?g|png|webp)$/i;

export function findFolderCover(rawFiles) {
  const list = Array.from(rawFiles || []);
  const match =
    list.find((f) => COVER_NAME_RE.test(f.name)) ||
    list.find((f) => f.type?.startsWith('image/') && /cover|folder|album|front/i.test(f.name));
  if (!match) return null;
  return { url: URL.createObjectURL(match), blob: match };
}

export async function extractAudioMetadata(file) {
  const empty = { title: '', artist: '', album: '', coverUrl: null, coverBlob: null };
  if (!file) return empty;
  try {
    const id3 = await parseId3v2(file);
    if (id3) return id3;
    const mp4 = await parseMp4(file);
    if (mp4) return mp4;
    const flac = await parseFlac(file);
    if (flac) return flac;
  } catch {
    // Gracefully fall back to filename parsing if a file has malformed tags.
  }
  return empty;
}
