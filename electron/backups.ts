import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { type BrowserWindow, dialog, Notification, shell } from 'electron'
import { z } from 'zod'
import type { Store } from '../harness/store'
import {
  BackupPassword,
  type BackupProgress,
  BackupTargetInput,
  type BackupView,
  LOCAL_BACKUP,
  type SavedBackupTarget,
} from '../shared/backup'
import type { HarnessEvent, NengyongBotBridge } from '../shared/bridge'
import { newId } from '../shared/newId'
import { strings } from '../shared/strings'
import { KeyFile, keyFileOf, newDataKey, openKeyFile, PLAIN_CODEC, sealedCodec } from './backupCodec'
import {
  afterRun,
  type BackupSecrets,
  type BackupSettings,
  dueIds,
  readBackupSecrets,
  readBackupSettings,
  type SavedTarget,
  statusOf,
  toNotice,
  writeBackupSecrets,
  writeBackupSettings,
} from './backupSettings'
import {
  type BackupPlace,
  collectFiles,
  type HashCache,
  restoreSnapshot,
  SNAPSHOT,
  snapshotsOf,
  writeSnapshot,
} from './backupSnapshot'
import { type BackupStore, createFolderStore } from './backupStore'
import { checkBackup, importData, isInside } from './dataDir'
import type { Handler } from './handlers'
import { createObjectStore } from './objectStore'
import { createWebdavStore } from './webdavStore'

const BACKUPS_DIR = 'backups'
const KEY_FILE = 'key.json'
const FIRST_CHECK_MS = 2 * 60_000 // after launch, once the app has settled
const CHECK_EVERY_MS = 60 * 60_000
const PROGRESS_EVERY_MS = 250

const Source = z.string().min(1).max(100)
const SnapshotId = z.string().regex(SNAPSHOT)

interface Options {
  home: string
  dataDir: string
  appDir: string // the install folder, which the installer empties on uninstall
  store: Store
  emit: (event: HarnessEvent) => void
  window: () => BrowserWindow | null
  restart: () => void
}

/**
 * The automatic backups: once a day to this computer and to each cloud place, the last BACKUP_KEEP_DAYS days kept, and
 * restoring one of them. Cloud backups are sealed here with a data key that only the backup password opens.
 */
export function createBackups({ home, dataDir, appDir, store, emit, window, restart }: Options) {
  let settings = readBackupSettings(home)
  writeBackupSettings(home, settings) // a first start keeps the id it just gave this computer
  let secrets = readBackupSecrets(home)
  let progress: BackupProgress | null = null
  let running: Promise<void> | null = null
  let isRestoring = false
  let progressShownAt = 0
  const hashes: HashCache = new Map()

  const localDir = () => settings.localDir ?? path.join(home, BACKUPS_DIR)
  const save = (next: BackupSettings) => {
    writeBackupSettings(home, next)
    settings = next
  }
  const saveSecrets = (next: BackupSecrets) => {
    writeBackupSecrets(home, next)
    secrets = next
  }

  const view = (): BackupView => ({
    localDir: localDir(),
    local: viewOf(statusOf(settings, LOCAL_BACKUP)),
    targets: settings.targets.map((target) => ({ ...target, status: viewOf(statusOf(settings, target.id)) })),
    hasPassword: secrets.dataKey !== null,
    progress,
  })
  const publish = () => emit({ kind: 'backup', backup: view() })
  const showProgress = (next: BackupProgress, isFinal = false) => {
    progress = next
    if (!isFinal && Date.now() - progressShownAt < PROGRESS_EVERY_MS) return
    progressShownAt = Date.now()
    publish()
  }

  const targetOf = (id: string): SavedTarget => {
    const target = settings.targets.find((item) => item.id === id)
    if (!target) throw new Error(strings().backup.errors.unknownTarget)
    return target
  }
  const placeOf = (id: string): BackupPlace => {
    if (id === LOCAL_BACKUP) return { store: createFolderStore(localDir()), codec: PLAIN_CODEC }
    const target = targetOf(id)
    if (secrets.dataKey === null) throw new Error(strings().backup.errors.noDataKey)
    return {
      store: storeOf(target, secrets.passwords[id] ?? ''),
      codec: sealedCodec(Buffer.from(secrets.dataKey, 'base64')),
    }
  }

  async function backUp(ids: string[]) {
    const percents = Object.fromEntries(ids.map((id) => [id, 0]))
    showProgress({ kind: 'backup', percents }, true)
    let workDir: string | undefined
    try {
      workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nengyongbot-backup-'))
      const files = await collectFiles(store, dataDir, workDir, hashes).catch((error) => {
        throw new Error(strings().backup.errors.collectFailed(messageOf(error)))
      })
      const at = Date.now()
      for (const id of ids) {
        let failure: string | null = null
        try {
          const place = placeOf(id)
          if (id !== LOCAL_BACKUP && settings.keyFile) await place.store.write(KEY_FILE, keyFileText(settings.keyFile))
          await writeSnapshot(place, files, at, { id: settings.computerId, name: os.hostname() }, (percent) => {
            percents[id] = Math.min(percent, 99)
            showProgress({ kind: 'backup', percents: { ...percents } })
          })
        } catch (error) {
          failure = messageOf(error)
        }
        percents[id] = 100
        record(id, failure)
        showProgress({ kind: 'backup', percents: { ...percents } }, true)
      }
    } catch (error) {
      for (const id of ids) if (percents[id] !== 100) record(id, messageOf(error))
    } finally {
      if (workDir) await fs.promises.rm(workDir, { recursive: true, force: true }).catch(cleanupFailed)
      progress = null
      publish()
      notice()
    }
  }

  const record = (id: string, failure: string | null) =>
    save({
      ...settings,
      statuses: { ...settings.statuses, [id]: afterRun(statusOf(settings, id), Date.now(), failure) },
    })

  /** Backs up `ids` unless a backup or restore is running; a backup already running is waited for instead. */
  function run(ids: string[]): Promise<void> {
    if (running) return running
    if (isRestoring || ids.length === 0) return Promise.resolve()
    running = backUp(ids).finally(() => {
      running = null
    })
    return running
  }

  function notice() {
    const now = Date.now()
    const ids = toNotice(settings, now).filter(
      (id) => id === LOCAL_BACKUP || settings.targets.some((target) => target.id === id),
    )
    if (ids.length === 0 || !Notification.isSupported()) return
    const names = ids.map((id) =>
      id === LOCAL_BACKUP ? strings().backup.page.local : strings().backup.providers[targetOf(id).provider].name,
    )
    const shown = new Notification({
      title: strings().backup.notice.title,
      body: strings().backup.notice.body(strings().backup.page.names(names)),
    })
    shown.on('click', () => {
      const current = window()
      if (current?.isMinimized()) current.restore()
      current?.show()
      current?.focus()
      emit({ kind: 'open-settings', page: 'data' })
    })
    shown.show()
    save({
      ...settings,
      statuses: Object.fromEntries(
        Object.entries(settings.statuses).map(([id, status]) => [
          id,
          ids.includes(id) ? { ...status, noticedAt: now } : status,
        ]),
      ),
    })
  }

  async function saveTarget(input: BackupTargetInput, password: string | null): Promise<SavedBackupTarget> {
    const existing = input.id === null ? null : targetOf(input.id)
    const secret = input.secret || (existing ? (secrets.passwords[existing.id] ?? '') : '')
    if (!secret) throw new Error(strings().backup.errors.noSecret)
    const target: SavedTarget = {
      id: existing?.id ?? newId('backup-'),
      provider: input.provider,
      connection: input.connection,
      isPaused: existing?.isPaused ?? false,
    }
    const store = storeOf(target, secret)
    await store.check()
    const theirs = await readKeyFile(store)
    let { dataKey } = secrets
    let { keyFile } = settings
    if (dataKey === null || keyFile === null) {
      const known = theirs ?? keyFile
      if (password === null) return { kind: 'needs-password', isNew: known === null }
      const opened = known
        ? { dataKey: await openKeyFile(known, password), keyFile: known }
        : await newDataKey(password)
      dataKey = opened.dataKey.toString('base64')
      keyFile = opened.keyFile
    } else if (theirs && theirs.keyId !== keyFile.keyId) {
      throw new Error(strings().backup.errors.otherKey)
    }
    await store.write(KEY_FILE, keyFileText(keyFile))
    saveSecrets({ dataKey, passwords: { ...secrets.passwords, [target.id]: secret } })
    const targets = existing
      ? settings.targets.map((item) => (item.id === target.id ? target : item))
      : [...settings.targets, target]
    const statuses = existing
      ? { ...settings.statuses, [target.id]: { ...statusOf(settings, target.id), failure: null } }
      : settings.statuses
    save({ ...settings, keyFile, targets, statuses })
    publish()
    void run([target.id])
    return { kind: 'saved', backup: view() }
  }

  async function moveLocalDir(): Promise<string | null> {
    const words = strings().backup
    const options = {
      title: words.dialogs.movePick,
      buttonLabel: words.dialogs.movePickButton,
      properties: ['openDirectory' as const, 'createDirectory' as const],
    }
    const parent = window()
    const picked = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    const chosen = picked.canceled ? undefined : picked.filePaths[0]
    if (!chosen) return null
    const target = path.join(chosen, words.folderName)
    if (isInside(target, dataDir)) throw new Error(words.errors.insideData)
    if (isInside(target, appDir)) throw new Error(words.errors.insideApp)
    if (isInside(target, localDir())) throw new Error(words.errors.insideBackups)
    if (fs.existsSync(target)) throw new Error(words.errors.folderExists(target))
    if (running || isRestoring) throw new Error(words.errors.busy)
    try {
      if (fs.existsSync(localDir())) await fs.promises.cp(localDir(), target, { recursive: true })
    } catch (error) {
      await fs.promises.rm(target, { recursive: true, force: true })
      throw new Error(words.errors.moveFailed(messageOf(error)))
    }
    const previous = localDir()
    save({ ...settings, localDir: target })
    await fs.promises.rm(previous, { recursive: true, force: true })
    publish()
    return target
  }

  async function changePassword(current: string, next: string) {
    if (!settings.keyFile) throw new Error(strings().backup.errors.noDataKey)
    const dataKey = await openKeyFile(settings.keyFile, current)
    const keyFile = await keyFileOf(dataKey, next)
    save({ ...settings, keyFile })
    for (const target of settings.targets) {
      try {
        await placeOf(target.id).store.write(KEY_FILE, keyFileText(keyFile))
      } catch {
        // a place that cannot be reached now gets the new key file with its next backup
      }
    }
    publish()
  }

  async function restore(source: string, id: string) {
    if (running || isRestoring) throw new Error(strings().backup.errors.busy)
    const place = placeOf(source)
    isRestoring = true
    let staging: string | undefined
    try {
      staging = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'nengyongbot-restore-'))
      showProgress({ kind: 'restore', step: 'download', percent: 0 }, true)
      await restoreSnapshot(place, id, staging, (percent) =>
        showProgress({ kind: 'restore', step: 'download', percent }),
      )
      checkBackup(staging, dataDir)
      showProgress({ kind: 'restore', step: 'replace', percent: 100 }, true)
    } catch (error) {
      if (staging) await fs.promises.rm(staging, { recursive: true, force: true }).catch(cleanupFailed)
      isRestoring = false
      progress = null
      publish()
      throw error
    }
    try {
      importData(store, dataDir, staging)
    } catch (error) {
      dialog.showErrorBox(strings().backup.dialogs.restoreFailed, messageOf(error))
    } finally {
      try {
        fs.rmSync(staging, { recursive: true, force: true })
      } catch (error) {
        cleanupFailed(error)
      }
      restart() // the store is closed either way; the next start opens whichever data is in place
    }
  }

  const handlers = {
    getBackup: () => view(),
    runBackup: () =>
      run([LOCAL_BACKUP, ...settings.targets.filter((target) => !target.isPaused).map((target) => target.id)]),
    openBackupDir: async () => {
      await fs.promises.mkdir(localDir(), { recursive: true })
      const error = await shell.openPath(localDir())
      if (error) throw new Error(strings().backup.errors.cannotOpen(error))
    },
    moveBackupDir: () => moveLocalDir(),
    saveBackupTarget: (input, password) =>
      saveTarget(BackupTargetInput.parse(input), password === null ? null : BackupPassword.parse(password)),
    removeBackupTarget: (id) => {
      const target = targetOf(Source.parse(id))
      saveSecrets({
        ...secrets,
        passwords: Object.fromEntries(Object.entries(secrets.passwords).filter(([key]) => key !== target.id)),
      })
      save({
        ...settings,
        targets: settings.targets.filter((item) => item.id !== target.id),
        statuses: Object.fromEntries(Object.entries(settings.statuses).filter(([key]) => key !== target.id)),
      })
      publish()
      return view()
    },
    pauseBackupTarget: (id, isPaused) => {
      const target = targetOf(Source.parse(id))
      const paused = z.boolean().parse(isPaused)
      save({
        ...settings,
        targets: settings.targets.map((item) => (item.id === target.id ? { ...item, isPaused: paused } : item)),
      })
      publish()
      return view()
    },
    changeBackupPassword: (current, next) => changePassword(BackupPassword.parse(current), BackupPassword.parse(next)),
    backupSnapshots: (source) => snapshotsOf(placeOf(Source.parse(source)), settings.computerId),
    restoreBackup: (source, id) => restore(Source.parse(source), SnapshotId.parse(id)),
  } satisfies Partial<Record<keyof NengyongBotBridge, Handler>>

  return {
    handlers,
    /** Checks a while after launch, then every hour, for places due their backup of the day. */
    start() {
      const check = () => void run(dueIds(settings, Date.now()))
      setTimeout(check, FIRST_CHECK_MS)
      setInterval(check, CHECK_EVERY_MS)
    },
  }
}

const viewOf = ({ lastAt, failure }: ReturnType<typeof statusOf>) => ({ lastAt, failure })

const cleanupFailed = (error: unknown) => console.error('could not remove the temporary backup directory:', error)

function storeOf(target: Pick<SavedTarget, 'provider' | 'connection'>, secret: string): BackupStore {
  const { connection } = target
  switch (connection.kind) {
    case 'webdav':
      return createWebdavStore(connection, secret)
    case 'object-storage':
      return createObjectStore(target.provider, connection, secret)
    default:
      return connection satisfies never
  }
}

async function readKeyFile(store: BackupStore): Promise<KeyFile | null> {
  const text = await store.read(KEY_FILE)
  if (!text) return null
  try {
    return KeyFile.parse(JSON.parse(text.toString('utf8')))
  } catch (error) {
    throw new Error(strings().backup.errors.unreadable, { cause: error })
  }
}

const keyFileText = (keyFile: KeyFile) => Buffer.from(JSON.stringify(keyFile, null, 2))

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
