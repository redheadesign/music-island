import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { expect, userEvent } from 'storybook/test'
import { InterfacePalettePicker } from '../../features/settings/InterfacePalettePicker'
import type { InterfacePaletteId } from '../../shared/lib/interfacePalette'
import type { Locale } from '../../shared/lib/types'

function PalettePreview({ locale }: { locale: Locale }) {
  const [value, setValue] = useState<InterfacePaletteId>('custom')
  const [accent, setAccent] = useState('#f76100')
  return <div className="settings-control-group"><InterfacePalettePicker value={value} customAccent={accent} onAccentChange={setAccent} onChange={setValue} locale={locale} /></div>
}

const meta = {
  title: 'Molecules/InterfacePalettePicker', component: InterfacePalettePicker,
  parameters: { workshop: { width: 420 } },
  render: (_args, context) => <PalettePreview locale={context.globals.locale} />,
} satisfies Meta<typeof InterfacePalettePicker>
export default meta
export const Presets: StoryObj<typeof meta> = {
  name: 'Свой цвет · вызов с клавиатуры и возврат к палитре',
  args: { locale: 'ru', customAccent: '#f76100', value: 'custom', onChange: () => {}, onAccentChange: () => {} },
  play: async ({ canvas }) => {
    const custom = canvas.getByRole('button', { name: /^(Свой цвет|Custom color)$/ })
    const ocean = canvas.getByRole('radio', { name: /^(Океан|Ocean)$/ })
    await expect(custom).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.queryByRole('dialog')).toBeNull()
    custom.focus()
    await userEvent.keyboard('{Enter}')
    const input = canvas.getByRole('textbox', { name: 'HEX' })
    await expect(input).toHaveFocus()
    await expect(custom).toHaveAttribute('aria-expanded', 'true')
    const bounds = canvas.getByRole('dialog').getBoundingClientRect()
    await expect(bounds.left).toBeGreaterThanOrEqual(0)
    await expect(bounds.right).toBeLessThanOrEqual(window.innerWidth)
    await expect(bounds.top).toBeGreaterThanOrEqual(0)
    await expect(bounds.bottom).toBeLessThanOrEqual(window.innerHeight)
    await userEvent.clear(input)
    await userEvent.type(input, '#d932aa')
    await userEvent.keyboard('{Enter}')
    await expect(custom).toHaveFocus()
    await expect(canvas.queryByRole('dialog')).toBeNull()
    await userEvent.click(custom)
    await expect(canvas.getByRole('textbox', { name: 'HEX' })).toHaveValue('#D932AA')
    await userEvent.click(ocean)
    await expect(ocean).toBeChecked()
    await expect(ocean).toHaveFocus()
    await expect(custom).toHaveAttribute('aria-pressed', 'false')
    await expect(canvas.queryByRole('textbox', { name: 'HEX' })).toBeNull()
    await userEvent.click(custom)
    await expect(custom).toHaveAttribute('aria-pressed', 'true')
    await expect(canvas.getByRole('textbox', { name: 'HEX' })).toHaveValue('#D932AA')
    await userEvent.keyboard('{Escape}')
    await expect(custom).toHaveFocus()
    await expect(canvas.queryByRole('dialog')).toBeNull()
  },
}
