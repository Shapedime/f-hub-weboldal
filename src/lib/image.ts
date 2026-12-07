/** Crops an image file to a centred square and encodes it small enough for an avatar. */
export async function avatarFromFile(file: File, size = 256): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Válassz egy képfájlt.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('A képet nem sikerült beolvasni.'))
      i.src = url
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
    for (const quality of [0.86, 0.7, 0.5]) {
      let data = canvas.toDataURL('image/webp', quality)
      if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality)
      if (data.length < 150000) return data
    }
    throw new Error('A kép túl nagy.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
