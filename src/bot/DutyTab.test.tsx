import { cleanup, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { dutyOf } from '../../shared/duty'
import { renderDemoApp } from '../demo/renderDemoApp'
import { NavigationContext } from '../NavigationContext'
import { DutyTab } from './DutyTab'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const panel = () => screen.getByRole('complementary', { name: 'Bot 详情' })
const dialog = () => screen.getByRole('dialog')

async function openPanelOf(name: RegExp) {
  const demo = renderDemoApp()
  await demo.user.click(screen.getByRole('button', { name }))
  await demo.user.click(screen.getByRole('button', { name: '展开面板' }))
  await demo.user.click(within(panel()).getByRole('button', { name: /^Bot 核心/ }))
  return demo
}

it('opens Bot 核心 on the duty: why the bot is there, then what it does and when', async () => {
  await openPanelOf(/发版助理/)
  expect(within(panel()).getByRole('button', { name: /^职责/ })).toHaveAttribute('aria-pressed', 'true')
  const duty = within(panel()).getByRole('button', { name: /^让每个版本都清清楚楚/ })
  expect(duty.textContent).toBe(
    '让每个版本都清清楚楚、没有意外地发出去。发版前整理发版说明，先给你看合并前检查 CI、破坏性改动、提交信息发版当天盯着，有回滚的苗头马上说',
  )
})

it('shows how far the OKR has come while OKR mode is on, and the key results to look at', async () => {
  await openPanelOf(/发版助理/)
  const okr = within(panel()).getByRole('button', { name: /整体进度/ })
  expect(within(okr).getByText('3 个目标 · 6 条 KR')).toBeInTheDocument()
  expect(within(okr).getByText('1 条落后')).toBeInTheDocument()
  expect(within(okr).getByText('1 条有风险')).toBeInTheDocument()
})

it('opens the duty in a dialog with what it does, how, and whose the rest is', async () => {
  const { user } = await openPanelOf(/发版助理/)
  await user.click(within(panel()).getByRole('button', { name: /^让每个版本都清清楚楚/ }))
  const responsibilities = within(dialog()).getByRole('list', { name: '它负责的事' })
  expect(within(responsibilities).getAllByRole('listitem')[0].textContent).toBe(
    '发版前整理发版说明，先给你看从这一版合并的 PR 里整理，存进资料库 release/，你点头才贴出去',
  )
  const boundaries = within(dialog()).getByRole('list', { name: '不归它管' })
  expect(
    within(boundaries)
      .getAllByRole('listitem')
      .map((item) => item.textContent),
  ).toEqual(['写新功能归开发自己', '回用户的 issue归Bug 反馈整理'])
})

it('opens a key result from the OKR at a glance, with each report since, newest first', async () => {
  const { user } = await openPanelOf(/发版助理/)
  await user.click(within(panel()).getByRole('button', { name: /整体进度/ }))
  await user.click(within(dialog()).getByRole('button', { name: /^KR1每个版本发版前一天交发版说明v0.8 晚了半天/ }))
  expect(within(dialog()).getByRole('heading', { name: 'KR1 每个版本发版前一天交发版说明' })).toBeInTheDocument()
  const progress = within(dialog()).getByRole('list', { name: '进展' })
  expect(
    within(progress)
      .getAllByRole('listitem')
      .map((item) => item.textContent?.replace(/^\d+月\d+日/, '')),
  ).toEqual([
    'v0.8 晚了半天改为有风险v0.8 的 PR 到发版当天上午才合完，说明下午才交上',
    'v0.7 提前 1 天',
    'v0.6 提前 1 天正常',
  ])
})

it('turns the weekly review off from the OKR at a glance', async () => {
  const { user } = await openPanelOf(/发版助理/)
  await user.click(within(panel()).getByRole('button', { name: /整体进度/ }))
  const review = within(dialog()).getByRole('switch', { name: '每周复盘' })
  expect(review).toHaveAttribute('aria-checked', 'true')
  await user.click(review)
  expect(within(dialog()).getByRole('switch', { name: '每周复盘' })).toHaveAttribute('aria-checked', 'false')
  expect(within(dialog()).getByText('关着。有要改的，它在聊天里随时提')).toBeInTheDocument()
})

it('offers to plan the duty of a bot without one, from the panel and from the plus in the message box', async () => {
  const { user } = await openPanelOf(/GitHub 数据日报/)
  const messageBox = () => screen.getByRole('textbox', { name: /说点什么/ }) // filling it mounts a new one
  expect(within(panel()).getByText('还没定职责')).toBeInTheDocument()
  await user.click(within(panel()).getByRole('button', { name: /规划职责/ }))
  expect(messageBox().textContent).toBe('我们来规划一下你的职责')

  await user.click(screen.getByRole('button', { name: '添加' }))
  const menu = screen.getByRole('menu')
  expect(
    within(menu)
      .getAllByRole('menuitem')
      .map((item) => item.textContent),
  ).toEqual(['添加附件', '规划职责', '沉淀流程', '上传技能'])
  await user.click(within(menu).getByRole('menuitem', { name: '沉淀流程' }))
  expect(messageBox().textContent).toBe('把刚才这套做法存成流程：')
})

it('lists the duty the bot proposes once agreed, then drafts its OKR on a second card', async () => {
  const { user } = await openPanelOf(/GitHub 数据日报/)
  const messages = screen.getByTestId('messages')
  const agree = async (version: number) => {
    await user.click(screen.getByRole('button', { name: '发送' }))
    await user.click(
      await within(messages).findByRole('button', { name: new RegExp(`^职责 · 第 ${version} 版`) }, { timeout: 3000 }),
    )
    await user.click(screen.getByRole('button', { name: /看一看/ }))
    await user.click(within(dialog()).getByRole('button', { name: '定下来' }))
    expect(await within(messages).findByText(`职责定下来了 · 第 ${version} 版`)).toBeInTheDocument()
  }
  await user.click(within(panel()).getByRole('button', { name: /规划职责/ }))
  await agree(1)
  expect(within(panel()).getByRole('button', { name: /^每天把 GitHub 仓库的动静整理成一页/ })).toBeInTheDocument()

  await user.click(within(panel()).getByRole('button', { name: /^还没定/ }))
  await agree(2)
  expect(within(panel()).getByRole('button', { name: /整体进度/ })).toHaveTextContent('1 个目标 · 3 条 KR')
})

it('leaves the OKR out while OKR mode is off', () => {
  const duty = { ...dutyOf('写稿'), version: 1 }
  renderDuty(<DutyTab botId="writer" duty={duty} isOkrOn={false} onFill={() => {}} />)
  expect(screen.queryByText('OKR')).not.toBeInTheDocument()
})

it('shows each line of an old one-paragraph instruction as its own paragraph', () => {
  renderDuty(<DutyTab botId="writer" duty={dutyOf('第一段\n\n第二段')} isOkrOn onFill={() => {}} />)
  expect(screen.getByText('第一段')).toBeInTheDocument()
  expect(screen.getByText('第二段')).toBeInTheDocument()
})

function renderDuty(tab: ReactNode) {
  const navigation = {
    openBot: vi.fn(),
    openMessage: vi.fn(),
    openDuty: vi.fn(),
    openFlow: vi.fn(),
    openFlows: vi.fn(),
    openSkill: vi.fn(),
    openSkillFiles: vi.fn(),
    openMiniApp: vi.fn(),
    openTask: vi.fn(),
  }
  return render(<NavigationContext value={navigation}>{tab}</NavigationContext>)
}
