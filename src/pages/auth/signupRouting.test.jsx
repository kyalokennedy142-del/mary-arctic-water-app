import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const readSource = (relativePath) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8')

const mainSource = readSource('../../main.jsx')
const appSource = readSource('../../App.jsx')

const signupRedirectPattern =
  /<Route\s+path="\/signup"\s+element=\{<Navigate to="\/login" replace \/>\s*\}\s*\/>/

describe('public signup closure routing configuration', () => {
  it('main.jsx redirects /signup to /login', () => {
    expect(mainSource).toMatch(signupRedirectPattern)
  })

  it('App.jsx redirects /signup to /login', () => {
    expect(appSource).toMatch(signupRedirectPattern)
  })

  it('main.jsx no longer imports Signup', () => {
    expect(mainSource).not.toMatch(/import\s+Signup\s+from/)
  })

  it('App.jsx no longer imports Signup', () => {
    expect(appSource).not.toMatch(/import\s+Signup\s+from/)
  })

  it('main.jsx keeps login, forgot-password and reset-password routes', () => {
    expect(mainSource).toMatch(/path="\/login"/)
    expect(mainSource).toMatch(/path="\/forgot-password"/)
    expect(mainSource).toMatch(/path="\/reset-password"/)
  })

  it('App.jsx keeps login, forgot-password and reset-password routes', () => {
    expect(appSource).toMatch(/path="\/login"/)
    expect(appSource).toMatch(/path="\/forgot-password"/)
    expect(appSource).toMatch(/path="\/reset-password"/)
  })
})