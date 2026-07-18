/**
 * Drive helpers — mọi thứ nằm trong appDataFolder/.polynote/
 * Port từ index.html (§2 DRIVE HELPERS), thêm phần đọc `version` để phát hiện xung đột.
 */
import { driveFetch } from './auth'

export const APP_FOLDER_NAME = '.polynote'
export const NODES_FOLDER_NAME = 'nodes'
export const MANIFEST_FILE = 'manifest.json'
export const SETTINGS_FILE = 'settings.json'
export const KEYRING_FILE = 'keyring.enc'

const FILES_URL = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files'

/** Tên file do app tự đặt, nhưng vẫn escape để query Drive không vỡ */
const escapeQ = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

export interface DriveFile {
  id: string
  name: string
  /** tăng mỗi lần file đổi — dùng để phát hiện thiết bị khác vừa ghi đè */
  version?: string
}

let appFolderId: string | null = null
let nodesFolderId: string | null = null

export async function driveQuery(q: string): Promise<DriveFile[]> {
  const url = `${FILES_URL}?q=${encodeURIComponent(q)}&spaces=appDataFolder&fields=files(id,name,version)&pageSize=1000`
  const res = await driveFetch(url)
  const data = await res.json()
  return data.files ?? []
}

async function createFolder(name: string, parent: string): Promise<string> {
  const res = await driveFetch(`${FILES_URL}?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      parents: [parent],
    }),
  })
  const data = await res.json()
  if (!data.id) throw new Error('Không tạo được thư mục ' + name)
  return data.id
}

async function findOrCreateFolder(name: string, parent: string): Promise<string> {
  const found = await driveQuery(
    `name='${escapeQ(name)}' and mimeType='application/vnd.google-apps.folder'` +
      ` and '${parent}' in parents and trashed=false`,
  )
  if (found.length) return found[0].id
  return createFolder(name, parent)
}

/** Tạo (nếu chưa có) .polynote/ và .polynote/nodes/ — gọi ngay sau khi kết nối */
export async function ensureAppFolders(): Promise<void> {
  appFolderId = await findOrCreateFolder(APP_FOLDER_NAME, 'appDataFolder')
  nodesFolderId = await findOrCreateFolder(NODES_FOLDER_NAME, appFolderId)
}

export function getAppFolderId(): string {
  if (!appFolderId) throw new Error('Chưa gọi ensureAppFolders()')
  return appFolderId
}

export function getNodesFolderId(): string {
  if (!nodesFolderId) throw new Error('Chưa gọi ensureAppFolders()')
  return nodesFolderId
}

export async function findInFolder(name: string, folderId: string): Promise<DriveFile | null> {
  const files = await driveQuery(
    `name='${escapeQ(name)}' and '${folderId}' in parents and trashed=false`,
  )
  return files.length ? files[0] : null
}

/** Tạo file mới (multipart) hoặc ghi đè file đã có (uploadType=media) */
export async function uploadBytes(
  name: string,
  bytes: Uint8Array | ArrayBuffer,
  folderId: string,
  existingId: string | null = null,
  mimeType = 'application/octet-stream',
): Promise<DriveFile> {
  // TS lib mô tả Uint8Array là ArrayBufferLike nên không khớp BlobPart; ở runtime thì hợp lệ
  const part = bytes as unknown as BlobPart
  if (existingId) {
    const res = await driveFetch(`${UPLOAD_URL}/${existingId}?uploadType=media&fields=id,name,version`, {
      method: 'PATCH',
      headers: { 'Content-Type': mimeType },
      body: new Blob([part], { type: mimeType }),
    })
    return await res.json()
  }
  const metadata = { name, mimeType, parents: [folderId] }
  const form = new FormData()
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
  form.append('file', new Blob([part], { type: mimeType }))
  const res = await driveFetch(`${UPLOAD_URL}?uploadType=multipart&fields=id,name,version`, {
    method: 'POST',
    body: form,
  })
  const data = await res.json()
  if (!data.id) throw new Error('Upload không trả về file ID')
  return data
}

export async function downloadBytes(fileId: string): Promise<ArrayBuffer> {
  const res = await driveFetch(`${FILES_URL}/${fileId}?alt=media`)
  return await res.arrayBuffer()
}

export async function downloadText(fileId: string): Promise<string> {
  const res = await driveFetch(`${FILES_URL}/${fileId}?alt=media`)
  return await res.text()
}

export async function deleteFile(fileId: string): Promise<void> {
  await driveFetch(`${FILES_URL}/${fileId}`, { method: 'DELETE' })
}

/** Đọc `version` hiện tại trên Drive mà không tải nội dung — dùng để kiểm tra xung đột */
export async function getVersion(fileId: string): Promise<string | null> {
  try {
    const res = await driveFetch(`${FILES_URL}/${fileId}?fields=version`)
    const data = await res.json()
    return data.version ?? null
  } catch {
    return null
  }
}

// ====== JSON tiện dụng cho manifest / settings ======

export async function readJsonFile<T>(name: string): Promise<{ data: T; file: DriveFile } | null> {
  const file = await findInFolder(name, getAppFolderId())
  if (!file) return null
  const text = await downloadText(file.id)
  return { data: JSON.parse(text) as T, file }
}

export async function writeJsonFile(
  name: string,
  data: unknown,
  existingId: string | null = null,
): Promise<DriveFile> {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  return uploadBytes(name, bytes, getAppFolderId(), existingId, 'application/json')
}
