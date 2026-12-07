import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import ProtectedRoute from './ProtectedRoute'

const mocks = vi.hoisted(() => ({
  auth: { user: { id: 'user-1' }, userRole: 'owner', loading: false, authError: null },
  useAuth: vi.fn(() => mocks.auth)
}))

vi.mock('@/context/AuthContext', () => ({ useAuth: mocks.useAuth }))

function renderRoute(path = '/dashboard') {
  return render(createElement(MemoryRouter, { initialEntries: [path] },
    createElement(Routes, null,
      createElement(Route, {
        path: '/login',
        element: createElement('p', null, 'Login page')
      }),
      createElement(Route, {
        path: '/sales',
        element: createElement(ProtectedRoute, null, createElement('p', null, 'Sales page'))
      }),
      createElement(Route, {
        path: '*',
        element: createElement(ProtectedRoute, null, createElement('p', null, 'Protected page'))
      })
    )
  ))
}

describe('ProtectedRoute', () => {
  afterEach(() => {
    cleanup()
    mocks.auth = { user: { id: 'user-1' }, userRole: 'owner', loading: false, authError: null }
  })

  it.each([null, 'admin', ''])('rejects a missing or invalid role (%s)', (userRole) => {
    mocks.auth.userRole = userRole
    renderRoute()

    expect(screen.getByText('Authentication Error')).toBeTruthy()
    expect(screen.queryByText('Protected page')).toBeNull()
  })

  it('redirects an unauthenticated user to login', () => {
    mocks.auth.user = null
    renderRoute()

    expect(screen.getByText('Login page')).toBeTruthy()
  })

  it('restricts attendants to the sales route', () => {
    mocks.auth.userRole = 'attendant'
    renderRoute('/dashboard')

    expect(screen.getByText('Sales page')).toBeTruthy()
  })

  it('allows an attendant to use the sales route', () => {
    mocks.auth.userRole = 'attendant'
    renderRoute('/sales')

    expect(screen.getByText('Sales page')).toBeTruthy()
  })
})
