import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as db from './db'
import { createInitialState, createWorkout } from './program'
import App from './App'

const unsupportedState = { schemaVersion: 3, history: [{ id: 'irreplaceable-workout' }] }

describe('unsupported local data recovery', () => {
  beforeEach(async () => {
    await db.clearStoredState()
    await db.saveState(unsupportedState as unknown as ReturnType<typeof createInitialState>)
  })

  afterEach(() => vi.restoreAllMocks())

  it('does not autosave, flush, or erase existing data while recovery is displayed', async () => {
    const user = userEvent.setup()
    const save = vi.spyOn(db, 'saveState')
    const erase = vi.spyOn(db, 'clearStoredState')
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const draft = createInitialState()
    draft.activeSession = createWorkout(draft)
    db.persistActiveDraft(draft)
    const savedDraft = localStorage.getItem('lift-active-session-draft')

    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Could not open your local data' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /start workout/i })).not.toBeInTheDocument()

    // Allow the normal 80 ms autosave window to pass, then exercise the
    // page-hide path that also saves data when the app has loaded successfully.
    await act(async () => { await new Promise((resolve) => window.setTimeout(resolve, 120)) })
    fireEvent(window, new Event('pagehide'))
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByRole('heading', { name: 'Could not open your local data' })
    await user.click(screen.getByRole('button', { name: 'Erase and start fresh' }))

    expect(save).not.toHaveBeenCalled()
    expect(erase).not.toHaveBeenCalled()
    expect(localStorage.getItem('lift-active-session-draft')).toBe(savedDraft)
    await expect(db.loadState()).rejects.toThrow('The saved Lift data format is not supported.')
  })

  it('starts fresh only after the user explicitly confirms erasing the saved copy', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const erase = vi.spyOn(db, 'clearStoredState')

    render(<App />)
    await screen.findByRole('heading', { name: 'Could not open your local data' })
    await user.click(screen.getByRole('button', { name: 'Erase and start fresh' }))

    expect(await screen.findByRole('heading', { name: 'Competition' })).toBeInTheDocument()
    expect(confirm).toHaveBeenCalledWith('Erase the unreadable local data and start fresh?')
    expect(erase).toHaveBeenCalledTimes(1)
    expect((await db.loadState()).history).toEqual([])
  })
})
