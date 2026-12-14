/**
 * Client-side downscale for photos before upload. Phone photos are often
 * 4000px+/5-10 MB; Tesseract does not get more accurate past ~2400px on the
 * long edge for receipts, so we resize + re-encode to JPEG. Cuts transfer
 * time and backend OCR time. Falls back to the original file on any error,
 * and never returns a bigger file than the original.
 */
export const MAX_IMAGE_EDGE = 2400
export const IMAGE_QUALITY = 0.9
const SKIP_BELOW_BYTES = 1.5 * 1024 * 1024

export function imageCompressionDimensions(width: number, height: number, bytes: number) {
  let longest = Math.max(width, height)
  if (longest <= MAX_IMAGE_EDGE && bytes <= SKIP_BELOW_BYTES) return null
  let scale = Math.min(1, MAX_IMAGE_EDGE / longest)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export async function compressImageForUpload(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type)) return file
  if (typeof createImageBitmap !== 'function') return file
  try {
    let bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    let dimensions = imageCompressionDimensions(bitmap.width, bitmap.height, file.size)
    if (!dimensions) {
      bitmap.close()
      return file
    }
    let { width, height } = dimensions
    let canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    let ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return file
    }
    ctx.fillStyle = '#ffffff' // flatten PNG alpha so JPEG has no black background
    ctx.fillRect(0, 0, width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    let blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', IMAGE_QUALITY),
    )
    if (!blob || blob.type !== 'image/jpeg' || blob.size >= file.size) return file
    let name = file.name.replace(/\.(png|jpe?g)$/i, '') + '.jpg'
    return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file
  }
}
