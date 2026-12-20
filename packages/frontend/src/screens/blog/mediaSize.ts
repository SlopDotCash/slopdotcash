// spec/backend/blog.md, "An upload is reserved for its size, sent in numbered parts by the holder of its upload address, and completes only with every part"
export interface MediaSize {
  readonly width: number;
  readonly height: number;
}

export async function mediaSizeOf(file: File, video: boolean): Promise<MediaSize> {
  if (!video) {
    const bitmap = await createImageBitmap(file);
    try {
      const size = { width: bitmap.width, height: bitmap.height };
      if (size.width <= 0 || size.height <= 0) throw new Error("The image could not be read.");
      return size;
    } finally {
      bitmap.close();
    }
  }
  const source = URL.createObjectURL(file);
  try {
    return await new Promise<MediaSize>((resolve, reject) => {
      const element = document.createElement("video");
      element.preload = "metadata";
      element.onloadedmetadata = () => resolve({ width: element.videoWidth, height: element.videoHeight });
      element.onerror = () => reject(new Error("The video could not be read."));
      element.src = source;
    });
  } finally {
    URL.revokeObjectURL(source);
  }
}
