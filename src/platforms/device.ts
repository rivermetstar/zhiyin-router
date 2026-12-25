export function canShareOnDevice(text: string, file?: File) {
  if (typeof navigator.share !== 'function') return false
  if (file && (!file.size || file.size > 40 * 1024 * 1024 || !/^(?:image|video)\//.test(file.type))) return false
  try {
    if (file && (!navigator.canShare || !navigator.canShare({ files: [file] }))) return false
    return !navigator.canShare || navigator.canShare({ text: text.trim(), ...(file ? { files: [file] } : {}) })
  } catch { return false }
}

export async function deviceShare(text: string, file?: File) {
  if (!text.trim() || !canShareOnDevice(text, file)) throw Error('当前浏览器不支持分享这个文件，请直接在聊天中添加。')
  await navigator.share({ text: text.trim(), ...(file ? { files: [file] } : {}) })
  // OS completion may mean only that the share sheet opened. Never infer a send, the recipient or the actual app.
}
