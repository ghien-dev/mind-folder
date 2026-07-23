import { useEffect, useRef, useState } from 'react'
import { useAppState, setState, getState, lockScreen, expandTo, focusTreeNode } from './store'
import { isInVault, type AnyNode } from './drive/manifest'
import { createFolder, createFile, readContent, writeContent, repositionAfter } from './repo'
import { contentVaultOf } from './drive/manifest'
import { getPlugin } from './plugins/registry'
import { displayNoteType } from './crypto/node'
import { flushAll, flushContent } from './drive/sync'
import { requireVaultKey } from './gate'
import { announceNewVault } from './actions'
import { GateHost } from './GateHost'
import { createVaultSecret } from './crypto/keyring'
import { MainToolbar } from './explorer/MainToolbar'
import { SidebarSearch } from './explorer/SidebarSearch'
import { KeyboardHints } from './explorer/KeyboardHints'
import { FolderTree } from './explorer/FolderTree'
import { FolderView } from './explorer/FolderView'
import { Breadcrumb } from './explorer/Breadcrumb'
import { VaultFrameRivets } from './explorer/VaultIcon'
import { ContextMenu, type MenuTarget } from './explorer/ContextMenu'
import { CreateModal, CreateDropdown } from './explorer/CreateMenu'
import {
  NewFolderDialog,
  type FolderKind,
  type VaultCredentials,
} from './explorer/NewFolderDialog'
import { ConnectScreen } from './screens/ConnectScreen'
import { SetupScreen } from './screens/SetupScreen'
import { PinScreen } from './screens/PinScreen'
import { MigrateScreen } from './screens/MigrateScreen'
import { needsMigration } from './db'
import { loadSession, saveSession } from './session'
import { requestToken } from './drive/auth'
import { initFromDrive } from './repo'
import { loadSettings } from './crypto/settings'

/** Không thao tác bao lâu thì bắt nhập lại PIN */
const IDLE_LOCK_MS = 15 * 60 * 1000
/** Tab bị ẩn bao lâu thì khoá — máy để mở trên bàn là rủi ro thật hơn cả trộm từ xa */
const HIDDEN_LOCK_MS = 5 * 60 * 1000

export default function App() {
  const state = useAppState()

  // Khôi phục phiên sau khi tải lại trang
  useEffect(() => {
    if (state.phase !== 'boot') return
    let cancelled = false

    void (async () => {
      const saved = loadSession()
      if (!saved?.connected) {
        if (!cancelled) setState({ phase: 'connect' })
        return
      }
      try {
        // Người dùng đã cấp quyền rồi — xin lại token im lặng thay vì bắt bấm nút
        await requestToken(true)
        const hasData = await initFromDrive()
        const settings = hasData ? await loadSettings() : null
        if (cancelled) return
        if (!settings) {
          setState({ phase: 'connect' })
          return
        }
        setState({
          settings,
          currentFolderId: saved.currentFolderId,
          openFileId: saved.openFileId,
          phase: 'pin',
        })
        expandTo(saved.currentFolderId)
      } catch {
        // Quyền hết hạn hoặc trình duyệt chặn — quay về màn hình kết nối
        if (!cancelled) setState({ phase: 'connect' })
      }
    })()

    return () => {
      cancelled = true
    }
  }, [state.phase])

  const enterApp = async () => {
    // Khoá màn hình KHÔNG đóng két, nên đường này chỉ chạm tới trường hợp tải lại
    // trang: khoá két nằm trong RAM nên đã mất. Mở lại editor khi đó chỉ ra lỗi
    // giải mã, nên quay về thư mục và để người dùng tự mở lại.
    const s = getState()
    if (s.openFileId) {
      const vault = contentVaultOf(s.manifest, s.openFileId)
      if (vault && !s.vaultKeys[vault]) setState({ openFileId: null })
    }
    setState({ phase: (await needsMigration()) ? 'migrate' : 'ready' })
  }

  // Ghi lại chỗ đang đứng để lần tải trang sau quay về đúng đó
  useEffect(() => {
    if (state.phase !== 'ready') return
    saveSession({
      connected: true,
      currentFolderId: state.currentFolderId,
      openFileId: state.openFileId,
      screenLocked: false,
    })
  }, [state.phase, state.currentFolderId, state.openFileId])

  switch (state.phase) {
    case 'boot':
      return <div className="screen screen-center" />

    case 'connect':
      return <ConnectScreen />
    case 'setup':
      return <SetupScreen onDone={() => void enterApp()} />
    case 'pin':
      return <PinScreen onUnlocked={() => void enterApp()} />
    case 'migrate':
      return <MigrateScreen onDone={() => setState({ phase: 'ready' })} />
    default:
      return <Explorer />
  }
}

function Explorer() {
  const state = useAppState()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [menu, setMenu] = useState<MenuTarget | null>(null)
  const [newFolderParent, setNewFolderParent] = useState<string | null>(null)
  /** Modal "Tạo mới" từ nút ＋ trên cây */
  const [createIn, setCreateIn] = useState<string | null>(null)
  /**
   * Mục mới phải nằm ngay dưới mục nào (phím Enter = "tạo cùng cấp"). null = nối
   * vào cuối danh sách. Phải sống qua cả NewFolderDialog nên không gộp vào createIn.
   */
  const [createAfter, setCreateAfter] = useState<string | null>(null)
  /** Dropdown "Tạo mới" khi chuột phải vào vùng trống */
  const [createMenu, setCreateMenu] = useState<{ parentId: string; x: number; y: number } | null>(
    null,
  )
  /** Loại thư mục đã chọn từ menu Tạo mới, chuyển tiếp sang NewFolderDialog */
  const [pendingFolderKind, setPendingFolderKind] = useState<FolderKind | null>(null)
  /** Chuỗi tìm kiếm đã xác nhận ở sidebar — rỗng nghĩa là hiện cả cây */
  const [search, setSearch] = useState('')

  useIdleLock()

  const unlockVault = async (vaultId: string) => {
    if (await requireVaultKey(vaultId, 'Cần passphrase để mở Két sắt này')) expandTo(vaultId)
  }

  const openFolder = (id: string) => {
    setState({ currentFolderId: id, openFileId: null })
    expandTo(id)
    setSidebarOpen(false)
    // Cố tình KHÔNG hỏi passphrase ngay khi bước vào một két đang khoá: két hiện ra
    // như một thư mục trống có biểu tượng ở giữa, bấm vào đó mới hỏi. Đập hộp thoại
    // vào mặt người dùng chỉ vì họ lỡ bấm trúng một két là cách nhanh nhất khiến họ
    // bấm Huỷ theo phản xạ.
  }

  /** Breadcrumb đi tới đâu cũng được — file và thư mục cư xử như nhau */
  const navigateTo = (id: string) => {
    const node = getState().manifest.nodes[id]
    if (node?.type === 'file') void openFile(id)
    else openFolder(id)
  }

  /** Một lối vào duy nhất cho mọi thứ tạo mới, dùng chung bởi nút ＋ và menu chuột phải */
  const handleCreate = async (parentId: string, kindId: string) => {
    setCreateIn(null)
    setCreateMenu(null)

    if (kindId === 'folder' || kindId === 'vault') {
      setNewFolderParent(parentId)
      setPendingFolderKind(kindId === 'vault' ? 'vault' : 'normal')
      return
    }
    const noteType = kindId.replace(/^note:/, '')
    if (!(await requireVaultKey(parentId, 'Cần passphrase để tạo ghi chú trong Két sắt'))) return
    const id = await createFile(parentId, noteType)
    expandTo(id)

    if (createAfter) repositionAfter(id, createAfter)
    setCreateAfter(null)

    // Cha có thể là một FILE (mục con của file, kiểu Notion). currentFolderId phải
    // luôn trỏ vào thư mục — gán id của file vào đó sẽ làm hỏng breadcrumb và
    // khung nhìn trung tâm, cả hai đều giả định mình đang đứng ở một thư mục.
    const parent = getState().manifest.nodes[parentId]
    setState({
      openFileId: id,
      ...(parent?.type === 'folder' ? { currentFolderId: parentId } : {}),
    })
    // Con trỏ bàn phím nhảy tới mục vừa tạo, và cây lấy lại focus để mũi tên chạy
    // tiếp ngay — tạo xong mà phải với chuột đi bấm lại vào cây thì hỏng cả mạch
    focusTreeNode(id)
  }

  const openFile = async (id: string) => {
    // Mở file trong Két sắt cần khoá của ĐÚNG két đó — hỏi ngay thay vì để editor hiện trống
    if (!(await requireVaultKey(id, 'Cần passphrase để mở file trong Két sắt'))) return
    setState({ openFileId: id })
    expandTo(id) // để dòng của nó hiện ra trong cây, kể cả khi cha đang gập
    setSidebarOpen(false)
  }

  const handleCreateFolder = async (
    name: string,
    kind: FolderKind,
    creds?: VaultCredentials,
  ) => {
    const parentId = newFolderParent ?? state.currentFolderId
    setNewFolderParent(null)
    setPendingFolderKind(null)

    let id: string
    let announce = false
    if (kind === 'vault' && creds) {
      announce = true
      // PIN lấy từ phiên — người dùng vừa nhập nó lúc mở app, hỏi lại là thừa
      const pin = state.sessionPin
      if (!pin) return
      const { secret, key } = await createVaultSecret(creds.passphrase, creds.hint, pin)
      id = await createFolder({ parentId, name, vault: { secret, key } })
    } else {
      if (!(await requireVaultKey(parentId, 'Cần passphrase để tạo thư mục trong Két sắt'))) return
      id = await createFolder({ parentId, name })
    }

    if (createAfter) repositionAfter(id, createAfter)
    setCreateAfter(null)

    // Vào thẳng thư mục vừa tạo và bung cây tới nó — người dùng tạo nó là để dùng ngay
    setState({ currentFolderId: id, openFileId: null })
    expandTo(id)
    focusTreeNode(id)

    // Nhắc sau khi đã vào trong két: người dùng đang NHÌN thấy két mở, đúng lúc để
    // nói rằng lần đăng nhập sau nó sẽ không mở như vậy
    if (announce) await announceNewVault()
  }

  const openNode = state.openFileId ? state.manifest.nodes[state.openFileId] : null

  /**
   * Két đang bao lấy thứ người dùng đang xem — null nếu đang ở vùng thường.
   *
   * Tính từ chính node đi lên chứ không chỉ hỏi "node này có phải gốc két không":
   * đứng trong một thư mục con nằm sâu trong két thì nội dung vẫn đang được két đó
   * bảo vệ, mà khung viền lại biến mất thì nó thành ra nói dối đúng vào lúc người
   * dùng cần tin nhất.
   */
  const vaultId = contentVaultOf(state.manifest, state.openFileId ?? state.currentFolderId)

  return (
    <div className="app">
      <GateHost />

      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar${sidebarOpen ? ' open' : ''}`}>
        <SidebarSearch onSearch={setSearch} />
        <FolderTree
          currentFolderId={state.currentFolderId}
          search={search}
          onSelect={openFolder}
          onOpenFile={(id) => void openFile(id)}
          onCreate={(parentId, afterId) => {
            setCreateAfter(afterId ?? null)
            setCreateIn(parentId)
          }}
          onContextMenu={(e, node) => {
            e.preventDefault()
            setMenu({ node, x: e.clientX, y: e.clientY })
          }}
        />

        {/* Nhắc phím ngay dưới chân cây — chúng chỉ có tác dụng khi cây đang giữ
            con trỏ bàn phím, tức là sau khi bấm vào một dòng */}
        <KeyboardHints />
      </aside>

      <main className="main">
        {/* Thanh công cụ cố định, luôn nằm trên đường dẫn */}
        <MainToolbar onOpenSidebar={() => setSidebarOpen(true)} />

        {/* Khung két bao cả đường dẫn lẫn nội dung, chừa thanh công cụ ra ngoài: các
            nút trên đó là lệnh toàn cục, không thuộc về két nào. Khi không ở trong két
            thì .main-stage chỉ là một mắt xích flex trong suốt, không đổi bố cục gì. */}
        <div className={`main-stage${vaultId ? ' vault-frame' : ''}`}>
          {vaultId && <VaultFrameRivets />}

          <header className="main-header">
            {/* Một đường dẫn duy nhất cho cả file lẫn thư mục: mở file thì đoạn cuối
                chính là tên file, không còn header riêng cho trình soạn thảo */}
            <Breadcrumb
              nodeId={state.openFileId ?? state.currentFolderId}
              onNavigate={navigateTo}
            />
          </header>

          <div className="main-body">
            {openNode && openNode.type === 'file' ? (
              <FileEditor key={openNode.id} node={openNode} />
            ) : (
              <FolderView
                folderId={state.currentFolderId}
                onOpenFolder={openFolder}
                onOpenFile={(id) => void openFile(id)}
                onContextMenu={(e, node) => {
                  e.preventDefault()
                  setMenu({ node, x: e.clientX, y: e.clientY })
                }}
                onEmptyContextMenu={(e) => {
                  e.preventDefault()
                  setCreateMenu({
                    parentId: state.currentFolderId,
                    x: e.clientX,
                    y: e.clientY,
                  })
                }}
                onUnlock={(id) => void unlockVault(id)}
                onCreate={(parentId) => {
                  setCreateAfter(null)
                  setCreateIn(parentId)
                }}
              />
            )}
          </div>
        </div>
      </main>

      {menu && (
        <ContextMenu
          target={menu}
          onClose={() => setMenu(null)}
          onCreate={(parentId) => {
            setMenu(null)
            setCreateAfter(null)
            setCreateIn(parentId)
          }}
        />
      )}

      {createIn !== null && (
        <CreateModal
          onCancel={() => {
            setCreateIn(null)
            focusTreeNode() // ESC/Huỷ trả con trỏ về đúng node đang đứng
          }}
          onPick={(kindId) => void handleCreate(createIn, kindId)}
        />
      )}

      {createMenu && (
        <CreateDropdown
          x={createMenu.x}
          y={createMenu.y}
          onCancel={() => setCreateMenu(null)}
          onPick={(kindId) => void handleCreate(createMenu.parentId, kindId)}
        />
      )}

      {newFolderParent !== null && (
        <NewFolderDialog
          inheritedVault={isInVault(state.manifest, newFolderParent)}
          initialKind={pendingFolderKind ?? undefined}
          onCancel={() => {
            setNewFolderParent(null)
            setPendingFolderKind(null)
            focusTreeNode()
          }}
          onCreate={(name, kind, creds) => void handleCreateFolder(name, kind, creds)}
        />
      )}
    </div>
  )
}

function FileEditor({ node }: { node: AnyNode }) {
  const { metaCache } = useAppState()
  const [content, setContent] = useState<string | null>(null)
  const [error, setError] = useState('')
  const dirty = useRef(false)
  const latest = useRef('')

  useEffect(() => {
    let cancelled = false
    void readContent(node.id)
      .then((text) => {
        if (cancelled) return
        setContent(text ?? '')
        latest.current = text ?? ''
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      cancelled = true
    }
  }, [node.id])

  useEffect(() => {
    if (!dirty.current || content === null) return
    const t = setTimeout(() => {
      dirty.current = false
      void writeContent(node.id, latest.current)
    }, 400)
    return () => clearTimeout(t)
  }, [content, node.id])

  // Rời khỏi file khi còn thay đổi chưa lưu → đẩy nốt ngay, không chờ debounce
  useEffect(
    () => () => {
      if (dirty.current) {
        void writeContent(node.id, latest.current).then(() => flushContent(node.id))
      }
    },
    [node.id],
  )

  if (error) return <div className="empty-state">⚠️ {error}</div>
  if (content === null) return <div className="empty-state">Đang tải…</div>

  const noteType = displayNoteType(node, metaCache[node.id])
  const plugin = getPlugin(noteType)
  if (!plugin) return <div className="empty-state">Không có plugin cho loại «{noteType}»</div>

  return (
    <plugin.Editor
      noteId={node.id}
      content={content}
      onChange={(next) => {
        dirty.current = true
        latest.current = next
        setContent(next)
      }}
    />
  )
}

/**
 * Khoá phiên khi để không quá lâu, hoặc khi tab bị ẩn quá lâu. Với nội dung là
 * mật khẩu database và token API, két mở suốt ngày trên một tab bị quên là rủi ro
 * thật hơn nhiều so với tấn công từ xa.
 */
function useIdleLock() {
  useEffect(() => {
    let lastActive = Date.now()
    let hiddenSince = 0

    const touch = () => {
      lastActive = Date.now()
    }
    const events = ['mousedown', 'keydown', 'touchstart', 'wheel'] as const
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))

    const onVisibility = () => {
      if (document.hidden) hiddenSince = Date.now()
      else hiddenSince = 0
    }
    document.addEventListener('visibilitychange', onVisibility)

    const timer = setInterval(() => {
      if (getState().phase !== 'ready') return
      const idleTooLong = Date.now() - lastActive > IDLE_LOCK_MS
      const hiddenTooLong = hiddenSince > 0 && Date.now() - hiddenSince > HIDDEN_LOCK_MS
      if (idleTooLong || hiddenTooLong) {
        void flushAll().then(() => {
          // Đánh dấu để lần tải trang sau cũng hỏi PIN, không chỉ tab hiện tại
          const s = getState()
          saveSession({
            connected: true,
            currentFolderId: s.currentFolderId,
            openFileId: s.openFileId,
            screenLocked: true,
          })
          lockScreen()
        })
      }
    }, 20_000)

    return () => {
      events.forEach((e) => window.removeEventListener(e, touch))
      document.removeEventListener('visibilitychange', onVisibility)
      clearInterval(timer)
    }
  }, [])
}
