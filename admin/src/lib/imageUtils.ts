/**
 * Item photos are stored inside the quotation document in Firestore (1 MB limit per document),
 * so a phone photo is shrunk first: longest side 800 px, JPEG ~75% -> usually 40-120 KB.
 */
export function photoToDataUrl(file: File, maxSide = 800, quality = 0.75): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the photo'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This file is not a valid image'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width  = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) { reject(new Error('Could not process the photo')); return; }
        ctx.fillStyle = '#ffffff';            // JPEG has no transparency
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/** Firestore rejects documents over 1 MB. Throws a readable message before that happens. */
export function assertPhotosFit(images: (string | undefined)[]): void {
  const total = images.reduce((n, s) => n + (s?.length ?? 0), 0);
  if (total > 800_000) {
    throw new Error('The photos on this quotation are too large to save together. Remove a photo or use smaller pictures.');
  }
}
