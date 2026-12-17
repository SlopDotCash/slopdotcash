// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
export interface MediaSize {
  readonly width: number;
  readonly height: number;
}

export async function mediaSizeOf(file: File, video: boolean): Promise<MediaSize> {
  if (!video) {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  }
  const source = URL.createObjectURL(file);
  try {
    return await new Promise<MediaSize>((resolve, reject) => {
      const element = document.createElement("video");
      element.preload = "metadata";
      element.onloadedmetadata = () => (element.videoWidth > 0 && element.videoHeight > 0 ? resolve({ width: element.videoWidth, height: element.videoHeight }) : reject(new Error("The video could not be read.")));
      element.onerror = () => reject(new Error("The video could not be read."));
      element.src = source;
    });
  } finally {
    URL.revokeObjectURL(source);
  }
}
