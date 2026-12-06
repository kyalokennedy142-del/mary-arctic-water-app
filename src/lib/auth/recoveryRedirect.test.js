import { describe, expect, it } from 'vitest'
import { createRecoveryRedirectUrl, parseRecoveryTokensFromUrl, selectRecoveryAppOrigin } from './recoveryRedirect'

describe('password recovery redirect configuration', () => {
  it('uses the configured local development origin', () => {
    const origin = selectRecoveryAppOrigin({
      configuredOrigin: 'http://localhost:5173',
      vercelEnvironment: 'development'
    })

    expect(createRecoveryRedirectUrl(origin, 'http://localhost:5173'))
      .toBe('http://localhost:5173/#/reset-password')
  })

  it('uses the configured production origin when provided', () => {
    const origin = selectRecoveryAppOrigin({
      configuredOrigin: 'https://water.example.com',
      vercelEnvironment: 'production',
      vercelProductionUrl: 'fallback.vercel.app'
    })

    expect(createRecoveryRedirectUrl(origin, 'https://water.example.com'))
      .toBe('https://water.example.com/#/reset-password')
  })

  it('uses the Vercel production URL when no explicit origin is configured', () => {
    const origin = selectRecoveryAppOrigin({
      vercelEnvironment: 'production',
      vercelProductionUrl: 'mary-water.vercel.app'
    })

    expect(createRecoveryRedirectUrl(origin, 'https://mary-water.vercel.app'))
      .toBe('https://mary-water.vercel.app/#/reset-password')
  })

  it('uses the unique Vercel preview deployment URL', () => {
    const origin = selectRecoveryAppOrigin({
      vercelEnvironment: 'preview',
      vercelPreviewUrl: 'mary-water-git-feature-team.vercel.app'
    })

    expect(createRecoveryRedirectUrl(origin, 'https://mary-water-git-feature-team.vercel.app'))
      .toBe('https://mary-water-git-feature-team.vercel.app/#/reset-password')
  })

  it('keeps the PKCE authorization code in the query before the HashRouter fragment', () => {
    const redirectTo = createRecoveryRedirectUrl(
      'https://water.example.com',
      'https://water.example.com'
    )
    const callback = new URL(redirectTo)
    callback.searchParams.set('code', 'pkce-code')

    expect(callback.toString()).toBe(
      'https://water.example.com/?code=pkce-code#/reset-password'
    )
  })

  it('rejects missing configuration', () => {
    expect(() => createRecoveryRedirectUrl('', 'https://water.example.com'))
      .toThrow('Password recovery is not configured for this deployment.')
  })

  it.each([
    ['external origin', 'https://attacker.example'],
    ['insecure non-local origin', 'http://water.example.com'],
    ['path in origin setting', 'https://water.example.com/app'],
    ['credentials in origin setting', 'https://user:password@water.example.com']
  ])('rejects unsafe configuration with a %s', (_description, configuredOrigin) => {
    expect(() => createRecoveryRedirectUrl(configuredOrigin, 'https://water.example.com'))
      .toThrow(/origin configuration is invalid/)
  })
})

describe('nested recovery token parser', () => {
  const validUrl = 'https://water.example.com/#/reset-password#access_token=fake-access&refresh_token=fake-refresh&type=recovery'

  it('parses a valid nested-hash recovery URL', () => {
    expect(parseRecoveryTokensFromUrl(validUrl)).toMatchObject({
      accessToken: 'fake-access',
      refreshToken: 'fake-refresh',
      tokenType: 'bearer'
    })
  })

  it('rejects the wrong recovery type', () => {
    expect(parseRecoveryTokensFromUrl('https://water.example.com/#/reset-password#access_token=fake-access&refresh_token=fake-refresh&type=signup')).toBeNull()
  })

  it('rejects a missing access token', () => {
    expect(parseRecoveryTokensFromUrl('https://water.example.com/#/reset-password#refresh_token=fake-refresh&type=recovery')).toBeNull()
  })

  it('rejects a missing refresh token', () => {
    expect(parseRecoveryTokensFromUrl('https://water.example.com/#/reset-password#access_token=fake-access&type=recovery')).toBeNull()
  })

  it('rejects a malformed URL', () => {
    expect(parseRecoveryTokensFromUrl('not a url')).toBeNull()
  })
})
