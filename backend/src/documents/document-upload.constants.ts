import {
  SUPPORTED_DOCUMENT_MIME_TYPES,
  isSupportedDocumentMimeType,
  verifyDocumentFileType,
} from './document-file.util';

/**
 * Thin aliases over document-file.util so the controller and the service share
 * ONE allow-list and ONE magic-byte validator (BE-337). Do not add a second
 * list here: extend document-file.util instead.
 */
export const ALLOWED_DOCUMENT_MIMETYPES: ReadonlySet<string> =
  SUPPORTED_DOCUMENT_MIME_TYPES;

export function isAllowedDocumentMimeType(mimetype: string): boolean {
  return isSupportedDocumentMimeType(mimetype);
}

export function unsupportedDocumentMimeTypeMessage(mimetype: string): string {
  return `Unsupported file type: ${mimetype}. Allowed: PDF, images, Word, Excel`;
}

/** Checks the file's leading bytes against the declared MIME type. */
export function contentMatchesMimeType(buffer: Buffer, mimetype: string): boolean {
  try {
    verifyDocumentFileType(buffer, mimetype);
    return true;
  } catch {
    return false;
  }
}
