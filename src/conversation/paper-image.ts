/** Inline, bounded images keep saved chats portable without references to temporary files. */
export type PaperImage = { id: string; dataUrl: string };
export const MAX_PAPER_IMAGES = 3;
export const MAX_IMAGE_BYTES = 1_048_576;

export function validPaperImages(value: unknown): value is PaperImage[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_PAPER_IMAGES &&
    value.every(
      (image: unknown) =>
        image !== null &&
        typeof image === "object" &&
        "id" in image &&
        typeof image.id === "string" &&
        image.id.length > 0 &&
        "dataUrl" in image &&
        typeof image.dataUrl === "string" &&
        image.dataUrl.length <= Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 32 &&
        /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/u.test(image.dataUrl)
    )
  );
}

/** Decode locally and reduce large screenshots before persisting or transmitting them. */
export async function preparePaperImage(doc: Document, file: File): Promise<PaperImage> {
  if (file.size > 20 * 1_048_576) throw new Error("图片过大，请粘贴小于 20 MB 的截图。");
  if (!/^image\/(?:png|jpeg|webp)$/u.test(file.type))
    throw new Error("请粘贴 PNG、JPEG 或 WebP 图片。");
  const win = doc.defaultView;
  if (!win) throw new Error("图片窗口已关闭。");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new win.FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = () => {
      reject(new Error("无法读取剪贴板图片，请重新截图。"));
    };
    reader.readAsDataURL(file);
  });
  const img = doc.createElementNS("http://www.w3.org/1999/xhtml", "img") as HTMLImageElement;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => {
      resolve();
    };
    img.onerror = () => {
      reject(new Error("图片无法解码，请重新截图。"));
    };
    img.src = dataUrl;
  });
  const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas") as HTMLCanvasElement;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("无法准备图片。");
  const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const id = `image-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    const image = {
      id,
      dataUrl: attempt === 0 ? canvas.toDataURL("image/png") : canvas.toDataURL("image/jpeg", 0.85)
    };
    if (validPaperImages([image])) return image;
    if (attempt > 0) {
      canvas.width = Math.round(canvas.width * 0.75);
      canvas.height = Math.round(canvas.height * 0.75);
    }
  }
  throw new Error("截图压缩后仍然过大，请缩小截图范围。");
}
