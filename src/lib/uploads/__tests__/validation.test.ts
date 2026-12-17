import { describe, expect, it } from "vitest";
import { validateUploadedFile } from "@/lib/uploads/validation";

describe("Upload File Validation", () => {
  it("accepts a valid PNG signature", async () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const file = new File([pngBytes], "timetable.png", { type: "image/png" });
    const result = await validateUploadedFile(file);
    expect(result.extension).toBe("png");
    expect(result.mimeType).toBe("image/png");
  });

  it("accepts a valid PDF signature", async () => {
    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj");
    const file = new File([pdfBytes], "schedule.pdf", {
      type: "application/pdf",
    });
    const result = await validateUploadedFile(file);
    expect(result.extension).toBe("pdf");
  });

  it("rejects spoofed MIME types that fail magic-byte check", async () => {
    const fakePng = new TextEncoder().encode("not actually a png file at all");
    const file = new File([fakePng], "evil.png", { type: "image/png" });
    await expect(validateUploadedFile(file)).rejects.toThrow(/does not match/);
  });

  it("rejects unsupported file types", async () => {
    const txt = new TextEncoder().encode("hello world");
    const file = new File([txt], "notes.txt", { type: "text/plain" });
    await expect(validateUploadedFile(file)).rejects.toThrow(/Unsupported file/);
  });
});
