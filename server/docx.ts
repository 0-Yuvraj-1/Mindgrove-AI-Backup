import zlib from 'node:zlib';

const EOCD_SIG = 0x06054b50;
const CD_SIG = 0x02014b50;
const LFH_SIG = 0x04034b50;
const MAX_XML_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function xmlToPlainText(xml: string): string {
  const withBreaks = xml
    .replace(/<w:tab\b[^>]*\/?>/gi, ' ')
    .replace(/<w:(?:br|cr)\b[^>]*\/?>/gi, '\n')
    .replace(/<\/w:(?:p|tr|tc)>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  return decodeXmlEntities(withBreaks)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function extractTextFromDocxBuffer(buffer: Buffer): string {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('The uploaded DOCX file is empty or too small to be a valid Word document.');
  }

  // Locate End of Central Directory record
  const minOffset = Math.max(0, buffer.length - 65557);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }

  if (eocdOffset === -1) {
    throw new Error(
      'Unable to read DOCX file: missing ZIP archive directory. Please make sure this is a valid .docx file (legacy .doc binary files are not supported).'
    );
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (cdOffset + cdSize > buffer.length) {
    throw new Error('The uploaded DOCX archive appears truncated or corrupted.');
  }

  const xmlSections: Array<{ priority: number; text: string }> = [];
  let foundDocumentXml = false;
  let offset = cdOffset;

  for (let idx = 0; idx < totalEntries && offset + 46 <= buffer.length; idx += 1) {
    if (buffer.readUInt32LE(offset) !== CD_SIG) {
      break;
    }

    const flags = buffer.readUInt16LE(offset + 8);
    const compressionMethod = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localHeaderOffset = buffer.readUInt32LE(offset + 42);

    const nameEnd = offset + 46 + nameLen;
    if (nameEnd > buffer.length) break;
    const entryName = buffer.subarray(offset + 46, nameEnd).toString('utf8');
    offset = nameEnd + extraLen + commentLen;

    const isDocMain = entryName === 'word/document.xml';
    const isDocAux =
      /^word\/(?:header|footer|footnotes|endnotes)\d*\.xml$/i.test(entryName);

    if (!isDocMain && !isDocAux) continue;
    if (isDocMain) foundDocumentXml = true;

    if ((flags & 0x1) !== 0) {
      throw new Error('This DOCX file is password-protected or encrypted and cannot be processed.');
    }

    if (uncompressedSize > MAX_XML_UNCOMPRESSED_BYTES) {
      throw new Error('This DOCX document XML payload exceeds the supported safety limit.');
    }

    if (localHeaderOffset + 30 > buffer.length || buffer.readUInt32LE(localHeaderOffset) !== LFH_SIG) {
      throw new Error('The uploaded DOCX file has a corrupted internal entry header.');
    }

    const lfhNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lfhExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buffer.length) {
      throw new Error('The uploaded DOCX file appears truncated.');
    }

    const compressedSlice = buffer.subarray(dataStart, dataEnd);
    let rawXmlBuffer: Buffer;
    if (compressionMethod === 0) {
      rawXmlBuffer = compressedSlice;
    } else if (compressionMethod === 8) {
      try {
        rawXmlBuffer = zlib.inflateRawSync(compressedSlice, {
          maxOutputLength: MAX_XML_UNCOMPRESSED_BYTES,
        });
      } catch {
        throw new Error('Could not decompress DOCX XML content. The file may be corrupted.');
      }
    } else {
      throw new Error(`Unsupported DOCX compression method (${compressionMethod}).`);
    }

    const extracted = xmlToPlainText(rawXmlBuffer.toString('utf8'));
    if (extracted) {
      xmlSections.push({
        priority: isDocMain ? 1 : 2,
        text: extracted,
      });
    }
  }

  if (!foundDocumentXml) {
    throw new Error('Invalid DOCX structure: missing word/document.xml inside archive.');
  }

  const combined = xmlSections
    .sort((a, b) => a.priority - b.priority)
    .map((s) => s.text)
    .join('\n\n')
    .trim();

  if (combined.length < 4) {
    throw new Error(
      'No readable text was found inside this DOCX document (it may be empty or contain only embedded images).'
    );
  }

  return combined;
}
