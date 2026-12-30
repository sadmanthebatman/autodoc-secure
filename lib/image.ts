const TARGET_CHARACTERS = 45_000; // about 33 KB: small enough to encrypt with RSA in reasonable time

/** Makes a photo small enough to be encrypted. Returns it as a JPEG data URL. */
export async function shrinkImage(file: File): Promise<string> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('This file is not a picture that the browser can open');
  });
  const canvas = document.createElement('canvas');
  let result = '';
  for (const size of [720, 560, 420, 320]) {
    const scale = Math.min(1, size / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff'; // JPEG has no transparency
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.75, 0.55, 0.4]) {
      result = canvas.toDataURL('image/jpeg', quality);
      if (result.length <= TARGET_CHARACTERS) return result;
    }
  }
  return result;
}
