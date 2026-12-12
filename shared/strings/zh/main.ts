export const main = {
  menu: {
    settings: '设置…',
    openLibrary: '打开本地资料库',
    openDataDir: '打开数据目录',
    openApp: '打开 Nengyong Bot',
    quit: '退出 Nengyong Bot',
  },
  cannotOpenData: 'Nengyong Bot 无法打开数据',
  homeInUse: {
    title: '同一份数据不能用两个 Nengyong Bot 打开',
    detail: (home: string) =>
      `另一个 Nengyong Bot 正在用 ${home}。后打开的会把前一个正在跑的后台任务当成中断，它们的结论也交不回来。先退出已经打开的那个；开发时用 NENGYONGBOT_HOME 换一个应用目录。`,
  },
  data: {
    missing: (moved: string, file: string) =>
      `找不到数据目录 ${moved}。它在移动硬盘上的话，接上后再打开；不要了就删掉 ${file}，会在默认位置从头开始。`,
    notAbsolute: (file: string) => `${file} 里应当是数据目录的完整路径，改正它，或删掉它在默认位置从头开始`,
    folderName: 'Nengyong Bot 数据',
    moveInside: '不能移到当前数据目录里面',
    insideApp: '不能放在 Nengyong Bot 的安装目录里：卸载时那里的文件会被一起删掉',
    folderExists: (target: string) => `已有同名的文件夹：${target}`,
    moveFailed: (reason: string) => `移动失败，数据没有改动：${reason}`,
    backupName: (stamp: string) => `Nengyong Bot 备份 ${stamp}`,
    backupExists: (target: string) => `已有同名的备份：${target}`,
    importInUse: '不能导入当前正在使用的数据目录',
    noData: (file: string) => `这个文件夹里没有 Nengyong Bot 的数据（${file}）`,
    importFailed: (reason: string) => `导入失败，数据没有改动：${reason}`,
    importRollbackFailed: (kept: string, reason: string) =>
      `导入失败，没能把原数据放回原处（${reason}）。原数据保留在 ${kept}。`,
    copyFailed: (reason: string) => `复制数据失败：${reason}`,
  },
  dataLeftApp: {
    title: '数据已移出安装目录',
    detail: (from: string, to: string) =>
      `数据原来在 Nengyong Bot 的安装目录里（${from}），卸载时会被一起删掉。现在移到了 ${to}，以后从这里打开。`,
  },
  dataInApp: {
    title: '数据还在安装目录里',
    detail: (dataDir: string, reason: string) =>
      `数据在 Nengyong Bot 的安装目录里（${dataDir}），卸载时会被一起删掉，自动移出没有成功：${reason}。请在「设置 · 数据」里把存储位置改到别处。`,
  },
  dataDialogs: {
    cancel: '取消',
    cannotOpen: (error: string) => `打不开数据目录：${error}`,
    movePick: '选择数据目录的新位置',
    movePickButton: '移到这里',
    moveDetail: (target: string, dataDir: string) =>
      `数据会复制到 ${target}，确认完整后删除原来的 ${dataDir}。数据多的话要等一会儿。`,
    moveConfirm: '把数据移到新位置并重启？',
    moveButton: '移动并重启',
    moveFailed: '没能移动数据，应用会重新打开',
    exportPick: '选择备份存放的位置',
    exportPickButton: '导出到这里',
    importPick: '选择要导入的备份文件夹',
    importPickButton: '导入',
    importDetail: (dataDir: string) =>
      `导入会替换当前的全部数据。当前数据会改名保留在 ${dataDir} 旁边，名字带 before-import。`,
    importConfirm: '用这份备份替换当前数据并重启？',
    importButton: '导入并重启',
    importFailed: '没能导入数据，应用会重新打开',
  },
  lan: {
    ownAddressOnly: '只接受这台电脑的局域网地址',
    sameOriginOnly: '不接受别的网页发来的请求',
    badDeviceName: '设备名称不对',
    notPaired: '这台设备还没连上电脑',
    desktopOnly: '这件事只能在电脑上做',
    noSuchPath: '没有这个地址',
    portInUse: (port: number) => `端口 ${port} 被别的程序占用了`,
    cannotStart: (reason: string) => `开不了局域网访问：${reason}`,
    tooLarge: '一次发的东西太大了',
  },
  pairing: {
    expired: '这个连接请求已经过期了',
    wrongCode: '配对码不对，照手机上显示的再输一遍',
  },
  library: {
    cannotOpen: (name: string, reason: string) => `打不开 ${name}：${reason}`,
    desktopOnly: '这个文件只能在电脑上打开',
    missing: '资料库里没有这个文件',
  },
  send: {
    attachmentTooLarge: '附件太大',
    tooLong: (max: number) => `消息太长了：最多 ${max} 字`,
    tooManyAttachments: (max: number) => `一次最多发 ${max} 个附件`,
    empty: '消息是空的',
  },
  accounts: {
    noKeychain: '系统钥匙串不可用，无法安全保存 Key',
    searchNeedsDeepSeek: '网络搜索只能用 DeepSeek 官方地址的账号',
    invalidInput: '输入不对',
    serviceMismatch: '账号和服务商对不上',
    needKey: '请填写 API Key',
    needName: '请给这个接口起个名字',
    noChatModels: '连上了，但它没有列出可以对话的模型。本机的服务要先下载模型',
    disconnected: '这个账号已经断开了',
  },
  emptyReply: '这条回复没有文字，点开看看',
  update: {
    cannotCheck: '连不上 GitHub Releases，稍后再试',
    cannotInstallHere: '这份安装不能在应用里更新，到 GitHub Releases 下载新版本',
    cannotDownload: '新版本没下载完，稍后重试',
    cannotInstall: '新版本装不上，到 GitHub Releases 下载安装',
    moveToApplications:
      '先把 Nengyong Bot 拖进「应用程序」文件夹再更新：从安装盘或「下载」里直接打开的应用不能更新自己',
  },
}
