// @vitest-environment node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dialog } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createStore } from '../harness/store'
import { LOCAL_BACKUP } from '../shared/backup'
import { createBackups } from './backups'
import { createFolderStore } from './backupStore'
import { DATABASE_FILE, LIBRARY_DIR } from './dataDir'

// the cloud is a folder per WebDAV folder name; a folder named broken cannot be reached
const cloud = vi.hoisted(() => ({ root: '' }))
vi.mock('./webdavStore', () => ({
  createWebdavStore: (connection: { folder: string }) => {
    const store = createFolderStore(path.join(cloud.root, connection.folder))
    if (connection.folder !== 'broken') return store
    return { ...store, check: () => Promise.reject(new Error('连不上 dav.example.com')) }
  },
}))
vi.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (text: string) => Buffer.from(`sealed:${text}`),
    decryptString: (data: Buffer) => data.toString().replace(/^sealed:/, ''),
  },
  dialog: { showErrorBox: vi.fn(), showOpenDialog: vi.fn() },
  Notification: { isSupported: () => false },
  shell: { openPath: vi.fn(async () => '') },
}))

const PASSWORD = 'correct horse battery'
const target = (folder: string) => ({
  id: null,
  provider: 'jianguoyun' as const,
  connection: { kind: 'webdav' as const, url: 'https://dav.jianguoyun.com/dav/', username: 'me@example.com', folder },
  secret: 'app-password',
})

/** One computer: its home, its data with a chat and a note, and the backups made from them. */
function computer(note: string) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'))
  const dataDir = path.join(home, 'data')
  fs.mkdirSync(path.join(dataDir, LIBRARY_DIR), { recursive: true })
  const store = createStore(path.join(dataDir, DATABASE_FILE))
  store.append('chief', { kind: 'user', text: note })
  fs.writeFileSync(path.join(dataDir, LIBRARY_DIR, 'note.md'), note)
  const restart = vi.fn()
  const backups = createBackups({
    home,
    dataDir,
    appDir: path.join(home, 'app'),
    store,
    emit: () => {},
    window: () => null,
    restart,
  })
  return { home, dataDir, store, restart, handlers: backups.handlers }
}

beforeEach(() => {
  cloud.root = fs.mkdtempSync(path.join(os.tmpdir(), 'cloud-'))
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

it('backs up to this computer and says when', async () => {
  const { home, handlers } = computer('第一台电脑')
  await handlers.runBackup()
  expect(handlers.getBackup().local.lastAt).not.toBeNull()
  expect(fs.readdirSync(path.join(home, 'backups', 'snapshots'))).toHaveLength(1)
})

it('reports a failed backup and allows retry when the temporary directory cannot be created', async () => {
  const { handlers, store } = computer('第一台电脑')
  vi.spyOn(fs.promises, 'mkdtemp').mockRejectedValueOnce(new Error('ENOSPC'))
  await handlers.runBackup()
  expect(handlers.getBackup().progress).toBeNull()
  expect(handlers.getBackup().local.failure?.message).toContain('ENOSPC')
  await handlers.runBackup()
  expect(handlers.getBackup().local.failure).toBeNull()
  expect(await handlers.backupSnapshots(LOCAL_BACKUP)).toHaveLength(1)
  store.close()
})

it('leaves a completed backup usable even when its temporary directory cannot be removed', async () => {
  const { handlers, store } = computer('第一台电脑')
  const remove = fs.promises.rm
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(fs.promises, 'rm').mockImplementation(async (dir, options) => {
    await remove(dir, options)
    if (path.basename(String(dir)).startsWith('nengyongbot-backup-')) throw new Error('EBUSY')
  })
  await handlers.runBackup()
  expect(log).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: 'EBUSY' }))
  expect(handlers.getBackup().progress).toBeNull()
  expect(handlers.getBackup().local.failure).toBeNull()
  expect(await handlers.backupSnapshots(LOCAL_BACKUP)).toHaveLength(1)
  store.close()
})

it('asks for a new backup password before the first cloud place, then backs up there sealed', async () => {
  const { handlers } = computer('第一台电脑的周报')
  expect(await handlers.saveBackupTarget(target('NengyongBot'), null)).toEqual({ kind: 'needs-password', isNew: true })
  expect(await handlers.saveBackupTarget(target('NengyongBot'), PASSWORD)).toMatchObject({ kind: 'saved' })
  await handlers.runBackup()
  const [placed] = handlers.getBackup().targets
  expect(placed?.status.lastAt).not.toBeNull()
  const stored = fs
    .readdirSync(path.join(cloud.root, 'NengyongBot'), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => fs.readFileSync(path.join(entry.parentPath, entry.name), 'latin1'))
  expect(stored.join('')).not.toContain('周报')
})

it('restores on another computer the backups the first one made, once it has their password', async () => {
  const first = computer('第一台电脑的周报')
  await first.handlers.saveBackupTarget(target('NengyongBot'), PASSWORD)
  await first.handlers.runBackup()

  const second = computer('第二台电脑')
  expect(await second.handlers.saveBackupTarget(target('NengyongBot'), null)).toEqual({
    kind: 'needs-password',
    isNew: false,
  })
  await expect(second.handlers.saveBackupTarget(target('NengyongBot'), 'not the password')).rejects.toThrow(
    '备份密码不对',
  )
  await second.handlers.saveBackupTarget(target('NengyongBot'), PASSWORD)
  // connecting backs the second computer up there at once: next to the first one's day, not over it
  await second.handlers.runBackup()
  const [placed] = second.handlers.getBackup().targets
  const snapshots = await second.handlers.backupSnapshots(placed?.id ?? '')
  const fromFirst = snapshots.find((snapshot) => snapshot.computer !== null)
  expect(snapshots).toHaveLength(2)
  await second.handlers.restoreBackup(placed?.id ?? '', fromFirst?.id ?? '')
  expect(second.restart).toHaveBeenCalled()
  expect(fs.readFileSync(path.join(second.dataDir, LIBRARY_DIR, 'note.md'), 'utf8')).toBe('第一台电脑的周报')
})

it('restores the day picked from this computer, keeping the current data beside it', async () => {
  const { dataDir, restart, handlers } = computer('备份时的周报')
  await handlers.runBackup()
  fs.writeFileSync(path.join(dataDir, LIBRARY_DIR, 'note.md'), '之后改坏了')
  const [snapshot] = await handlers.backupSnapshots(LOCAL_BACKUP)
  await handlers.restoreBackup(LOCAL_BACKUP, snapshot?.id ?? '')
  expect(restart).toHaveBeenCalled()
  expect(fs.readFileSync(path.join(dataDir, LIBRARY_DIR, 'note.md'), 'utf8')).toBe('备份时的周报')
  expect(fs.readdirSync(path.dirname(dataDir)).some((name) => name.startsWith('data.before-import-'))).toBe(true)
})

it.each([false, true])(
  'restarts once if cleanup fails after closing the database (import blocked: %s)',
  async (isBlocked) => {
    const { dataDir, store, restart, handlers } = computer('备份时')
    await handlers.runBackup()
    const [snapshot] = await handlers.backupSnapshots(LOCAL_BACKUP)
    store.append('chief', { kind: 'user', text: '备份之后' })
    if (isBlocked)
      vi.spyOn(fs, 'mkdtempSync').mockImplementationOnce(() => {
        throw new Error('ENOSPC')
      })
    const remove = fs.rmSync
    const cleanup = vi.spyOn(fs, 'rmSync').mockImplementationOnce((dir, options) => {
      remove(dir, options)
      throw new Error('EBUSY')
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await handlers.restoreBackup(LOCAL_BACKUP, snapshot.id)
    expect(cleanup).toHaveBeenCalledOnce()
    expect(restart).toHaveBeenCalledTimes(1)
    if (isBlocked)
      expect(dialog.showErrorBox).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('ENOSPC'))
    else expect(dialog.showErrorBox).not.toHaveBeenCalled()
    const reopened = createStore(path.join(dataDir, DATABASE_FILE))
    expect(reopened.history('chief').at(-1)).toMatchObject({ text: isBlocked ? '备份之后' : '备份时' })
    reopened.close()
  },
)

it('allows a retry if the restore directory cannot be created', async () => {
  const { store, restart, handlers } = computer('备份时')
  await handlers.runBackup()
  const [snapshot] = await handlers.backupSnapshots(LOCAL_BACKUP)
  vi.spyOn(fs.promises, 'mkdtemp').mockRejectedValueOnce(new Error('ENOSPC'))
  await expect(handlers.restoreBackup(LOCAL_BACKUP, snapshot.id)).rejects.toThrow('ENOSPC')
  expect(restart).not.toHaveBeenCalled()
  expect(store.history('chief')).toMatchObject([{ text: '备份时' }])
  await handlers.restoreBackup(LOCAL_BACKUP, snapshot.id)
  expect(restart).toHaveBeenCalledTimes(1)
})

it('keeps the restore error and allows retry when cleaning up a failed download also fails', async () => {
  const { store, restart, handlers } = computer('备份时')
  const remove = fs.promises.rm
  vi.spyOn(fs.promises, 'rm').mockImplementationOnce(async (dir, options) => {
    await remove(dir, options)
    throw new Error('EBUSY')
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  await expect(handlers.restoreBackup(LOCAL_BACKUP, '2026-12-02_missing')).rejects.toThrow('还没有备份')
  expect(restart).not.toHaveBeenCalled()
  expect(handlers.getBackup().progress).toBeNull()
  expect(store.history('chief')).toMatchObject([{ text: '备份时' }])
  await handlers.runBackup()
  expect(await handlers.backupSnapshots(LOCAL_BACKUP)).toHaveLength(1)
  store.close()
})

it('says why a cloud place failed, while this computer still backs up', async () => {
  const { handlers } = computer('周报')
  await handlers.saveBackupTarget(target('NengyongBot'), PASSWORD)
  await expect(handlers.saveBackupTarget(target('broken'), null)).rejects.toThrow('连不上')
  await handlers.runBackup()
  expect(handlers.getBackup().local.failure).toBeNull()
})

it('turns away a cloud folder whose backups were sealed with another password', async () => {
  const first = computer('第一台')
  await first.handlers.saveBackupTarget(target('First'), PASSWORD)
  const second = computer('第二台')
  await second.handlers.saveBackupTarget(target('Second'), 'another password')
  await expect(second.handlers.saveBackupTarget(target('First'), null)).rejects.toThrow('另一个备份密码')
})

it('changes the backup password without making earlier backups unreadable', async () => {
  const first = computer('改密码前的周报')
  await first.handlers.saveBackupTarget(target('NengyongBot'), PASSWORD)
  await first.handlers.runBackup()
  await expect(first.handlers.changeBackupPassword('wrong password', 'new password 123')).rejects.toThrow(
    '备份密码不对',
  )
  await first.handlers.changeBackupPassword(PASSWORD, 'new password 123')

  const second = computer('第二台')
  await expect(second.handlers.saveBackupTarget(target('NengyongBot'), PASSWORD)).rejects.toThrow('备份密码不对')
  await second.handlers.saveBackupTarget(target('NengyongBot'), 'new password 123')
  const [placed] = second.handlers.getBackup().targets
  expect(await second.handlers.backupSnapshots(placed?.id ?? '')).toMatchObject([{ computer: expect.any(String) }])
})
