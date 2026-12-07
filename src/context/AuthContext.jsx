"use client"

import { createContext, useContext, useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabaseClient'
import { debugAuth, debugAuthError, debugLock, startTiming, endTiming, addTimingEvent } from '@/lib/debug'
import { toast } from 'sonner'

export const AuthContext = createContext(null)

// Only roles explicitly stored in user_profiles are accepted.
const VALID_ROLES = ['owner', 'attendant']

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [userRole, setUserRole] = useState(null)
  const [loading, setLoading] = useState(true)
  const [authError, setAuthError] = useState(null)

  const authLockRef = useRef(false)
  const roleUpdateInProgressRef = useRef(new Map())
  const authRequestIdRef = useRef(0)
  const activeUserIdRef = useRef(null)

  // Fetch and validate the user role from the database.
  const getUserRole = async (userId) => {
    if (roleUpdateInProgressRef.current.has(userId)) {
      debugLock('🔒 Role fetch already in progress, returning cached promise', { userId })
      return roleUpdateInProgressRef.current.get(userId)
    }

    startTiming(`getRoleRole-${userId}`)
    addTimingEvent(`getRoleRole-${userId}`, 'role-fetch-start')

    const rolePromise = (async () => {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 3000)

        try {
          const { data: profile, error } = await supabase
            .from('user_profiles')
            .select('role')
            .eq('id', userId)
            .abortSignal(controller.signal)
            .single()

          clearTimeout(timeoutId)

          if (error) {
            debugAuthError(`⚠️ Role fetch query failed: ${error.message}`, { userId })
            // Fail closed when the database role lookup fails.
            return null
          }

          addTimingEvent(`getRoleRole-${userId}`, 'role-fetch-complete')
          // Reject missing or invalid database roles.
          const role = VALID_ROLES.includes(profile?.role) ? profile.role : null
          debugAuth(`✅ User role fetched: ${role}`, { userId })
          return role
        } catch (queryError) {
          clearTimeout(timeoutId)
          debugAuthError(`⚠️ Role fetch aborted/timeout: ${queryError.message}`, { userId })
          return null
        }
      } catch (error) {
        debugAuthError(`⚠️ Role fetch failed: ${error.message}`, { userId })
        return null
      } finally {
        roleUpdateInProgressRef.current.delete(userId)
        endTiming(`getRoleRole-${userId}`)
      }
    })()

    roleUpdateInProgressRef.current.set(userId, rolePromise)
    return rolePromise
  }

  useEffect(() => {
    let isMounted = true

    const initializeAuth = async () => {
      if (authLockRef.current) {
        debugLock('🔒 Auth already initializing, skipping duplicate', { lockActive: true })
        return
      }
      debugLock('🔓 Acquiring auth lock...')
      authLockRef.current = true
      startTiming('initializeAuth')
      addTimingEvent('initializeAuth', 'auth-lock-acquired')

      try {
        debugAuth('⏳ Setting up onAuthStateChange listener...')
        addTimingEvent('initializeAuth', 'listener-setup')
        debugAuth('✅ Auth init complete - listener is active and will restore session')
        addTimingEvent('initializeAuth', 'init-complete')
      } catch (error) {
        debugAuthError(`⚠️ Auth init error: ${error.message}`)
        if (isMounted) setLoading(false)
      } finally {
        authLockRef.current = false
        endTiming('initializeAuth')
        debugLock('🔓 Auth lock released')
      }
    }

    initializeAuth()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return

      if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !session?.user)) {
        debugAuth('📢 User signed out or session cleared')
        authRequestIdRef.current += 1
        activeUserIdRef.current = null
        setUser(null)
        setUserRole(null)
        setAuthError(null)
        setLoading(false)
        return
      }

      if (!session?.user) {
        debugAuth(`📢 Auth event without a session user: ${event}`)
        return
      }

      const sessionUser = session.user
      if (activeUserIdRef.current === sessionUser.id) {
        debugAuth(`📢 Auth event for current user: ${event}`)
        setUser(sessionUser)
        return
      }

      debugAuth(`📢 Auth event for a new user: ${event}`)

      const requestId = ++authRequestIdRef.current
      activeUserIdRef.current = sessionUser.id
      setUser(sessionUser)
      setUserRole(null)
      setAuthError(null)
      setLoading(true)

      // Defer role verification until after Supabase's synchronous callback returns.
      void Promise.resolve().then(async () => {
        if (!isMounted || requestId !== authRequestIdRef.current) return

        try {
          const role = await getUserRole(sessionUser.id)
          if (!isMounted || requestId !== authRequestIdRef.current) return

          if (!role) {
            setUserRole(null)
            setAuthError('Your account role could not be verified. Contact an owner.')
          } else {
            setUserRole(role)
            setAuthError(null)
          }

          setLoading(false)
        } catch (error) {
          if (!isMounted || requestId !== authRequestIdRef.current) return

          setUserRole(null)
          setAuthError('Unable to verify your account role. Please try again.')
          setLoading(false)
          debugAuthError(`Role verification failed: ${error.message}`, { userId: sessionUser.id })
        }
      })
    })

    return () => {
      isMounted = false
      authRequestIdRef.current += 1
      activeUserIdRef.current = null
      if (subscription?.unsubscribe) {
        subscription.unsubscribe()
      }
    }
  }, [])

  const signOut = async () => {
    try {
      await supabase.auth.signOut()
      toast.success('Logged out')
    } catch (error) {
      console.error('Logout error:', error)
    }
  }

  return (
    <AuthContext.Provider value={{ user, userRole, loading, signOut, authError }}>
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
