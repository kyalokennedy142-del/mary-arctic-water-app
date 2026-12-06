export function selectRecoveryAppOrigin({
  configuredOrigin,
  vercelEnvironment,
  vercelPreviewUrl,
  vercelProductionUrl
}) {
  if (configuredOrigin?.trim()) return configuredOrigin.trim()
  if (vercelEnvironment === 'preview' && vercelPreviewUrl) {
    return `https://${vercelPreviewUrl}`
  }
  if (vercelEnvironment === 'production' && vercelProductionUrl) {
    return `https://${vercelProductionUrl}`
  }
  return ''
}

export function parseRecoveryTokensFromUrl(href = (typeof window !== 'undefined' ? window.location.href : '')) {
  if (!href) return null

  let url
  try {
    url = new URL(href)
  } catch {
    return null
  }

  const hash = url.hash || ''
  const nestedHashIndex = hash.indexOf('#', 1)
  if (nestedHashIndex === -1) return null

  const nestedParams = new URLSearchParams(hash.slice(nestedHashIndex + 1))
  const accessToken = nestedParams.get('access_token')
  const refreshToken = nestedParams.get('refresh_token')
  const type = nestedParams.get('type')

  if (!accessToken || !refreshToken || type !== 'recovery') return null

  return {
    accessToken,
    refreshToken,
    expiresIn: nestedParams.get('expires_in'),
    expiresAt: nestedParams.get('expires_at'),
    tokenType: nestedParams.get('token_type') || 'bearer'
  }
}
export function createRecoveryRedirectUrl(configuredOrigin, currentOrigin) {
  if (!configuredOrigin) {
    throw new Error('Password recovery is not configured for this deployment.')
  }

  let appUrl
  let currentUrl
  try {
    appUrl = new URL(configuredOrigin)
    currentUrl = new URL(currentOrigin)
  } catch {
    throw new Error('Password recovery origin configuration is invalid.')
  }

  const isLocalHttpOrigin = appUrl.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(appUrl.hostname)

  if (
    !['https:', 'http:'].includes(appUrl.protocol) ||
    (appUrl.protocol === 'http:' && !isLocalHttpOrigin) ||
    appUrl.username ||
    appUrl.password ||
    appUrl.pathname !== '/' ||
    appUrl.search ||
    appUrl.hash ||
    appUrl.origin !== currentUrl.origin
  ) {
    throw new Error('Password recovery origin configuration is invalid for this site.')
  }

  return `${appUrl.origin}/#/reset-password`
}
