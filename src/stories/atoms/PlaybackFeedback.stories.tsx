import { IslandFeedback } from '../../shared/ui/PressFeedback'
import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { PlaybackButton, ReactionButton } from '../../features/music/MusicControls'
function Feedback({reducedMotion = false}: {reducedMotion?: boolean}) {
  const [playing, setPlaying]=useState(false), [liked,setLiked]=useState(false)
  return <IslandFeedback className="media-controls island-card island-surface" style={{position:'relative',display:'flex',gap:24,padding:24,width:'max-content',pointerEvents:'auto'}}>
    <PlaybackButton playing={playing} reducedMotion={reducedMotion} onClick={() => setPlaying((value) => !value)} />
    <ReactionButton kind="like" active={liked} reducedMotion={reducedMotion} onClick={() => setLiked((value) => !value)} />
  </IslandFeedback>
}
const meta = {title: 'Atoms/PlaybackFeedback',component: Feedback,parameters:{islandComponent:true,workshop:{width:300,height:140}}} satisfies Meta<typeof Feedback>
export default meta
type Story = StoryObj<typeof meta>
export const MouseAndKeyboard: Story = {name:'Нажатия мышью и клавиатурой',play:async ({canvasElement}) => {
  const canvas=within(canvasElement)
  await userEvent.click(canvas.getByRole('button',{name:'Play'}))
  await userEvent.click(canvas.getByRole('button',{name:'Pause'}))
  await userEvent.keyboard('{Enter}')
  await expect(canvas.getByRole('button',{name:'Pause'})).toBeInTheDocument()
  await userEvent.click(canvas.getByRole('button',{name:'Добавить в любимое'}))
  await expect(canvas.getByRole('button',{name:'Убрать из любимого'})).toHaveAttribute('aria-pressed','true')
}}
export const ReducedMotion: Story = {name:'Без движения',args:{reducedMotion:true},play:async ({canvasElement}) => {
  await userEvent.click(within(canvasElement).getByRole('button',{name:'Play'}))
  await expect(canvasElement.querySelector('.island-feedback__wave')).not.toBeInTheDocument()
}}

export const LocalHeart: Story = {
  name: 'Лайк · два удара и поворот внутри кнопки',
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const button = canvas.getByRole('button', { name: 'Добавить в любимое' })
    await userEvent.click(button)
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    if (!matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)').matches) {
      await expect(button.querySelector('[data-pulse]')).toBeInTheDocument()
    }
    await expect(canvasElement.querySelector('.island-feedback__wave')).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(button.querySelector('[data-pulse]')).not.toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    if (!matchMedia('(forced-colors: active)').matches) {
      // The pulse remounts its SVG on completion. Read the visible glyph on each check.
      await waitFor(() => {
        const glyph = button.querySelector('svg')!
        expect(glyph).toHaveAttribute('fill', 'currentColor')
        expect(getComputedStyle(glyph).color).toBe(getComputedStyle(button).color)
      })
    }
    await expect(canvasElement.querySelector('.island-feedback__wave')).not.toBeInTheDocument()
  },
}
