import { useAppState, closeAllVaults, lockVault } from '../store'
import { contentVaultOf } from '../drive/manifest'
import { choiceDialog, confirmDialog } from '../gate'
import { displayName } from '../crypto/node'
import { VaultIcon } from './VaultIcon'

/**
 * Đóng Két — chỉ hiện khi có ít nhất một két đang mở.
 *
 * Hỏi gì tuỳ theo chỗ đứng: đang ở trong một két đã mở thì cho chọn đóng riêng
 * két đó hay đóng hết; đứng ngoài thì chỉ có một việc hợp lý là đóng hết.
 */
export function CloseVaultButton() {
  const { vaultKeys, manifest, metaCache, currentFolderId } = useAppState()
  const openIds = Object.keys(vaultKeys)
  if (openIds.length === 0) return null

  const currentVault = contentVaultOf(manifest, currentFolderId)
  const currentIsOpen = !!currentVault && !!vaultKeys[currentVault]
  const currentNode = currentVault ? manifest.nodes[currentVault] : null
  const currentName = currentNode ? displayName(currentNode, metaCache[currentVault!]) : ''

  const handle = async () => {
    if (currentIsOpen && openIds.length > 1) {
      const pick = await choiceDialog(
        'Đóng Két sắt',
        `Bạn đang ở trong «${currentName}». Có ${openIds.length} két đang mở.`,
        [
          {
            value: 'current',
            label: `Chỉ đóng «${currentName}»`,
            desc: 'Các két khác vẫn mở',
          },
          {
            value: 'all',
            label: `Đóng tất cả ${openIds.length} két`,
            desc: 'Mọi két sẽ cần nhập lại passphrase',
          },
        ],
      )
      if (pick === 'current') lockVault(currentVault!)
      else if (pick === 'all') closeAllVaults()
      return
    }

    if (currentIsOpen) {
      const ok = await confirmDialog(
        `Đóng «${currentName}»?`,
        'Két sẽ cần nhập lại passphrase để mở. Thay đổi chưa lưu vẫn được đẩy lên Drive.',
        { confirmLabel: 'Đóng két' },
      )
      if (ok) lockVault(currentVault!)
      return
    }

    const ok = await confirmDialog(
      'Đóng tất cả Két sắt đang mở?',
      `Có ${openIds.length} két đang mở. Sau khi đóng, mỗi két sẽ cần nhập lại passphrase riêng của nó.`,
      { confirmLabel: 'Đóng tất cả' },
    )
    if (ok) closeAllVaults()
  }

  return (
    <button className="close-vault-btn" title="Đóng Két sắt" onClick={() => void handle()}>
      <VaultIcon size={16} />
      <span>Đóng Két</span>
      {openIds.length > 1 && <span className="close-vault-count">{openIds.length}</span>}
    </button>
  )
}
