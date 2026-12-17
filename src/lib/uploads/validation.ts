export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
] as const;

export type AllowedUploadMimeType = (typeof ALLOWED_UPLOAD_MIME_TYPES)[number];

export interface ValidatedUpload {
  buffer: Buffer;
  mimeType: AllowedUploadMimeType;
  originalName: string;
  extension: string;
}

function matchesSignature(buffer: Buffer, mimeType: AllowedUploadMimeType): boolean {
  if (buffer.length < 12) return false;

  switch (mimeType) {
    case "image/png":
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case "image/jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "image/webp":
      return (
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "application/pdf":
      return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
}

export function extensionForMime(mimeType: AllowedUploadMimeType): string {
  switch (mimeType) {
    case "image/png":
      return "png";
    case "image/jpeg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "application/pdf":
      return "pdf";
  }
}

export function sanitizeFileName(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "upload"
  );
}

export async function validateUploadedFile(file: File): Promise<ValidatedUpload> {
  if (!file || file.size === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds maximum allowed size of 10 MB.");
  }

  const mime = file.type as AllowedUploadMimeType;
  if (!ALLOWED_UPLOAD_MIME_TYPES.includes(mime)) {
    throw new Error(
      "Unsupported file format. Please upload a PNG, JPG, WebP, or PDF file."
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!matchesSignature(buffer, mime)) {
    throw new Error(
      "File content does not match the declared PNG, JPG, WebP, or PDF format."
    );
  }

  return {
    buffer,
    mimeType: mime,
    originalName: sanitizeFileName(file.name),
    extension: extensionForMime(mime),
  };
}

export function buildStorageObjectPath(
  userId: string,
  originalName: string,
  extension: string
): string {
  const base = originalName.replace(/\.[^.]+$/, "");
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `${userId}/${stamp}-${base}.${extension}`;
}
