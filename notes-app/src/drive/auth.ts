/**
 * OAuth Google Identity Services — token flow.
 * Port từ index.html (§1 GOOGLE OAUTH), giữ nguyên cách xin lại token khi 401.
 */

/** Dùng chung Client ID với két sắt ảnh/video ở index.html */
export const CLIENT_ID =
  '818963112226-tuivhrovg44avilklrng0084mesnfjmd.apps.googleusercontent.com'

/** Chỉ appdata: app không đụng tới bất kỳ file nào khác trên Drive của người dùng */
export const SCOPES = 'https://www.googleapis.com/auth/drive.appdata'

interface TokenResponse {
  access_token: string
  expires_in: number
  error?: string
}

interface TokenClient {
  callback: (resp: TokenResponse) => void
  requestAccessToken: (overrides?: { prompt?: string }) => void
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string
            scope: string
            callback: (resp: TokenResponse) => void
          }) => TokenClient
        }
      }
    }
  }
}

let accessToken: string | null = null
let tokenExpiresAt = 0
let tokenClient: TokenClient | null = null

export function isConnected(): boolean {
  return accessToken !== null
}

/** Chờ script GIS tải xong — nó được nạp async trong index.html */
function waitForGis(timeoutMs = 10000): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const started = Date.now()
    const tick = () => {
      if (window.google?.accounts?.oauth2) return resolve()
      if (Date.now() - started > timeoutMs) {
        return reject(new Error('Không tải được Google Identity Services. Kiểm tra kết nối mạng.'))
      }
      setTimeout(tick, 50)
    }
    tick()
  })
}

/**
 * @param silent Xin token mà KHÔNG hiện cửa sổ đồng ý.
 *
 * Dùng khi tải lại trang trong một phiên đã kết nối: người dùng đã cấp quyền rồi,
 * bắt họ bấm lại nút "Kết nối" mỗi lần F5 là vô nghĩa. Google chỉ chấp nhận nếu
 * quyền còn hiệu lực; hết hạn thì reject và ta quay về màn hình kết nối.
 */
export async function requestToken(silent = false): Promise<void> {
  await waitForGis()
  return new Promise((resolve, reject) => {
    if (!tokenClient) {
      tokenClient = window.google!.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: () => {},
      })
    }
    tokenClient.callback = (resp) => {
      if (resp.error) return reject(new Error(resp.error))
      accessToken = resp.access_token
      tokenExpiresAt = Date.now() + (resp.expires_in - 60) * 1000
      resolve()
    }
    // Cửa sổ im lặng không tự đóng khi bị chặn — đặt hạn để không treo mãi
    if (silent) {
      const timer = setTimeout(() => reject(new Error('Không xin được token im lặng')), 8000)
      const inner = tokenClient.callback
      tokenClient.callback = (resp) => {
        clearTimeout(timer)
        inner(resp)
      }
      tokenClient.requestAccessToken({ prompt: '' })
      return
    }
    tokenClient.requestAccessToken()
  })
}

/** Xoá token khỏi RAM — dùng khi khoá phiên */
export function forgetToken() {
  accessToken = null
  tokenExpiresAt = 0
}

/** Gọi Drive API, tự xin token lại nếu hết hạn hoặc gặp 401 */
export async function driveFetch(url: string, options: RequestInit = {}): Promise<Response> {
  if (!accessToken || Date.now() > tokenExpiresAt) {
    await requestToken()
  }
  const headers = new Headers(options.headers)
  headers.set('Authorization', 'Bearer ' + accessToken)

  let res = await fetch(url, { ...options, headers })
  if (res.status === 401) {
    await requestToken()
    headers.set('Authorization', 'Bearer ' + accessToken)
    res = await fetch(url, { ...options, headers })
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Drive API lỗi ${res.status}: ${body.slice(0, 200)}`)
  }
  return res
}
