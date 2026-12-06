"use client"

import { useState, useEffect, useRef } from 'react'
import { AlertCircle, Lock, Droplets, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabaseClient'
import { useNavigate } from 'react-router-dom'
import { parseRecoveryTokensFromUrl } from '@/lib/auth/recoveryRedirect'

const RECOVERY_SESSION_STORAGE_KEY = 'aqua-biz-recovery-user-id'
const RECOVERY_URL_PARAMS = [
  'access_token',
  'code',
  'code_verifier',
  'error',
  'error_code',
  'error_description',
  'error_uri',
  'provider_refresh_token',
  'provider_token',
  'refresh_token',
  'state',
  'token',
  'token_hash',
  'type'
]
let recoveryUserId = null

function cleanRecoveryUrl() {
  const hashRoute = window.location.hash.slice(1).split('#')[0].split('?')[0].replace(/\/+$/, '')
  if (hashRoute !== '/reset-password') return

  try {
    const url = new URL(window.location.href)
    const hadRecoveryParams =
      RECOVERY_URL_PARAMS.some((name) => url.searchParams.has(name)) ||
      window.location.hash.includes('#', 1)

    if (!hadRecoveryParams) return

    RECOVERY_URL_PARAMS.forEach((name) => url.searchParams.delete(name))
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}#/reset-password`
    )
  } catch {
    console.error('Unable to clean recovery credentials from the URL.')
  }
}

function clearRecoverySessionMarker() {
  recoveryUserId = null
  try {
    window.sessionStorage.removeItem(RECOVERY_SESSION_STORAGE_KEY)
  } catch {
    console.error('Unable to clear recovery session state.')
  }
}

function isRecoverySession(session) {
  const userId = session?.user?.id
  if (!userId) return false
  if (recoveryUserId === userId) return true

  try {
    const storedUserId = window.sessionStorage.getItem(RECOVERY_SESSION_STORAGE_KEY)
    if (storedUserId === userId) {
      recoveryUserId = userId
      return true
    }
    if (storedUserId) clearRecoverySessionMarker()
  } catch {
    console.error('Unable to read recovery session state.')
  }

  return false
}

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session?.user?.id) {
    recoveryUserId = session.user.id
    try {
      window.sessionStorage.setItem(RECOVERY_SESSION_STORAGE_KEY, recoveryUserId)
    } catch {
      console.error('Unable to persist recovery session state.')
    }
  } else if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
    clearRecoverySessionMarker()
  }
})

export default function ResetPassword() {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [recoveryStatus, setRecoveryStatus] = useState('loading')
  const [passwordUpdated, setPasswordUpdated] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)
  const passwordUpdateInFlightRef = useRef(false)

  useEffect(() => {
    let isMounted = true
    let hasRecoverySession = false
    let ordinarySessionTimer

    const finishValidation = (status) => {
      if (!isMounted || (hasRecoverySession && status !== 'ready')) return
      if (status === 'ready') hasRecoverySession = true
      clearTimeout(validationTimeout)
      clearTimeout(ordinarySessionTimer)
      setRecoveryStatus(status)
    }

    const validationTimeout = setTimeout(() => {
      finishValidation('error')
    }, 10000)

    const rejectOrdinarySession = () => {
      clearTimeout(ordinarySessionTimer)
      ordinarySessionTimer = setTimeout(() => {
        finishValidation('invalid')
      }, 0)
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return

      if (event === 'PASSWORD_RECOVERY' && session?.user?.id) {
        finishValidation('ready')
      } else if (event === 'INITIAL_SESSION') {
        if (!session) {
          finishValidation('invalid')
        } else if (isRecoverySession(session)) {
          finishValidation('ready')
        } else {
          rejectOrdinarySession()
        }
      } else if ((event === 'SIGNED_IN' || event === 'SIGNED_OUT') && !hasRecoverySession) {
        finishValidation('invalid')
      }
    })

    const waitForRecoverySession = async () => {
      const recoveryTokens = parseRecoveryTokensFromUrl()
      if (recoveryTokens) {
        try {
          const { data, error } = await supabase.auth.setSession({
            access_token: recoveryTokens.accessToken,
            refresh_token: recoveryTokens.refreshToken
          })
          if (error || !data?.session?.user?.id) {
            finishValidation('invalid')
            return
          }
          cleanRecoveryUrl()
          recoveryUserId = data.session.user.id
          try {
            window.sessionStorage.setItem(RECOVERY_SESSION_STORAGE_KEY, recoveryUserId)
          } catch {
            console.error('Unable to persist recovery session state.')
          }
          finishValidation('ready')
        } catch {
          finishValidation('error')
        }
        return
      }

      try {
        const { data: { session }, error } = await supabase.auth.getSession()
        if (error) {
          finishValidation('error')
        } else if (!session) {
          finishValidation('invalid')
        } else if (isRecoverySession(session)) {
          cleanRecoveryUrl()
          finishValidation('ready')
        } else {
          rejectOrdinarySession()
        }
      } catch {
        finishValidation('error')
      }
    }

    waitForRecoverySession()
    return () => {
      isMounted = false
      clearTimeout(validationTimeout)
      clearTimeout(ordinarySessionTimer)
      subscription?.unsubscribe()
    }
  }, [])

  const handleReset = async (e) => {
    e.preventDefault()
    if (passwordUpdateInFlightRef.current || passwordUpdated) return
    
    if (password.length < 6) {
      toast.error('Password must be at least 6 characters')
      return
    }
    
    if (password !== confirmPassword) {
      toast.error('Passwords do not match')
      return
    }
    
    passwordUpdateInFlightRef.current = true
    setIsLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error

      setPasswordUpdated(true)
      toast.success('Password updated successfully.')
    } catch {
      passwordUpdateInFlightRef.current = false
      toast.error('Unable to update password. Please try again.')
      setIsLoading(false)
      return
    }

    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      navigate('/login', { replace: true })
    } catch {
      setSignOutFailed(true)
    } finally {
      setIsLoading(false)
    }
  }

  if (passwordUpdated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-linear-to-br from-blue-50 via-white to-blue-50 p-4">
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-2xl bg-linear-to-br from-primary/20 to-primary-light/20 flex items-center justify-center mx-auto mb-4">
            <Droplets className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">Password Updated</h1>
          <p role="status" className="text-muted-foreground mb-6">
            Your password was updated successfully.
          </p>
          {signOutFailed ? (
            <>
              <p className="text-muted-foreground mb-6">
                We could not sign you out automatically. Continue to login with your new password.
              </p>
              <Button onClick={() => navigate('/login', { replace: true })} className="btn-primary-gradient rounded-xl w-full">
                Continue to Login
              </Button>
            </>
          ) : (
            <p className="text-muted-foreground">Signing you out...</p>
          )}
        </div>
      </div>
    )
  }

  if (recoveryStatus === 'invalid' || recoveryStatus === 'error') {
    const isInvalidLink = recoveryStatus === 'invalid'

    return (
      <div className="min-h-screen flex items-center justify-center bg-linear-to-br from-blue-50 via-white to-blue-50 p-4">
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-2xl bg-red-100 flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-8 h-8 text-red-600" />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">
            {isInvalidLink ? 'Reset Link Invalid or Expired' : 'Unable to Verify Reset Link'}
          </h1>
          <p className="text-muted-foreground mb-6">
            {isInvalidLink
              ? 'This password reset link may have expired or already been used. Request a new link to continue.'
              : 'We could not verify your recovery session. Try again or request a new reset link.'}
          </p>
          <div className="space-y-3">
            {!isInvalidLink && (
              <Button onClick={() => window.location.reload()} className="btn-primary-gradient rounded-xl w-full">
                Try Again
              </Button>
            )}
            <Button onClick={() => navigate('/forgot-password')} className="btn-primary-gradient rounded-xl w-full">
              Request a New Link
            </Button>
            <Button variant="ghost" onClick={() => navigate('/login')} className="w-full text-muted-foreground">
              Back to Login
            </Button>
          </div>
        </div>
      </div>
    )
  }

  if (recoveryStatus === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-linear-to-br from-blue-50 via-white to-blue-50 p-4">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-linear-to-br from-primary/20 to-primary-light/20 flex items-center justify-center mx-auto mb-4 animate-pulse">
            <Droplets className="w-8 h-8 text-primary" />
          </div>
          <p className="text-muted-foreground">Validating your reset link...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-linear-to-br from-blue-50 via-white to-blue-50 p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-linear-to-br from-primary/20 to-primary-light/20 flex items-center justify-center mx-auto mb-4">
            <Droplets className="w-8 h-8 text-primary" />
          </div>
          <h1 className="text-3xl font-bold text-gradient mb-2">New Password</h1>
          <p className="text-muted-foreground">Create a new password</p>
        </div>
        <div className="card p-8 shadow-xl">
          <form onSubmit={handleReset} className="space-y-4">
            <div className="space-y-2">
              <Label>New Password</Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input 
                  type={showPassword ? 'text' : 'password'} 
                  placeholder="••••••••" 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  className="pl-10 pr-10 rounded-xl" 
                  disabled={isLoading} 
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-primary"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Confirm Password</Label>
              <Input 
                type={showPassword ? 'text' : 'password'} 
                placeholder="••••••••" 
                value={confirmPassword} 
                onChange={(e) => setConfirmPassword(e.target.value)} 
                className="rounded-xl" 
                disabled={isLoading} 
              />
            </div>
            <Button type="submit" disabled={isLoading} className="btn-primary-gradient rounded-xl w-full">
              {isLoading ? 'Updating...' : 'Update Password'}
            </Button>
          </form>
        </div>
      </div>
    </div>
  )
}