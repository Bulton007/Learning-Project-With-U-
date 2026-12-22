import { Session } from '../dashboard/reads'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { LoaderCircle, LogOut, Moon, ShieldCheck, Sun } from 'lucide-react'
import SecurityGate from './SecurityGate'
import AccountForm from './AccountForm'
import { authRequest, messageFor } from './client'
import '@fontsource-variable/manrope'
import './account.css'

function Brand() {
  const gradient = useId()
  return (
    <span className="account-brand">
      <svg width="35" height="34" viewBox="0 0 42 40" aria-hidden="true">
        <defs><linearGradient id={gradient} x2=".9" y2=".85">
          <stop stopColor="#ddd4ff"/><stop offset=".52" stopColor="#a888ff"/>
          <stop offset="1" stopColor="#714afe"/>
        </linearGradient></defs>
        <path fill={'url(#' + gradient + ')'} d="M11 2H29C40 2 44 14 33 20C41 26 34 38 23 38H1L6 21H16L13 30H23C28 30 29 24 24 24H18L20 16H27C32 16 34 10 29 10H19L17 17H7Z"/>
      </svg>
      ByteBay
    </span>
  )
}

function Hardware({ admin }) {
  const [light, setLight] = useState(admin ? 'ice' : 'violet')
  return (
    <aside className="account-art" data-light={light}>
      <div className="account-photo" />
      <Brand/>
      <div className="account-caption">
        <h2>{admin ? <>Your store.<br/>Your workspace.</> : <>Your next build<br/>starts here.</>}</h2>
        <div className="account-lights" role="group" aria-label="Keyboard lighting">
          {['violet', 'ice', 'rose'].map(color =>
            <button key={color} aria-pressed={color === light} aria-label={color + ' lighting'}
              onClick={() => setLight(color)}><span/></button>)}
        </div>
      </div>
    </aside>
  )
}

export default function AccountApp({ client, Dashboard, Storefront }) {
  const admin = client === 'admin'
  const [dark, setDark] = useState(() => {
    try { return localStorage.getItem('bytebay:mode') !== 'light' }
    catch { return true }
  })
  const [path, setPath] = useState(location.pathname)
  const shopping = Storefront && (path === '/' || path === '/shop')
  const resume = useRef(null)
  const [profile, setProfile] = useState(undefined)
  const [error, setError] = useState('')
  const [backup, setBackup] = useState(null)
  const [busy, setBusy] = useState(false)
  const version = useRef(0)
  const navigate = useCallback((next, replace = false) => {
    if (location.pathname !== next) history[replace ? 'replaceState' : 'pushState'](null, '', next)
    setPath(next)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try { localStorage.setItem('bytebay:mode', dark ? 'dark' : 'light') }
    catch { /* The theme can still change without persistent storage. */ }
  }, [dark])

  const check = useCallback(async (afterLogin = false) => {
    const key = ++version.current
    try {
      const account = await authRequest(client, 'me')
      if (version.current === key) {
        setError('')
        setProfile(account)
        if (afterLogin && resume.current) navigate('/shop', true)
      }
    } catch (err) {
      if (version.current !== key) return
      setProfile(null)
      if (err.status === 401) {
        setError(afterLogin ? 'Please enable cookies for this site and sign in again.' : '')
      } else {
        setError(messageFor(err))
      }
    }
  }, [client, navigate])

  useEffect(() => {
    check()
    function back() { setPath(location.pathname) }
    window.addEventListener('popstate', back)
    return () => {
      version.current++
      window.removeEventListener('popstate', back)
    }
  }, [check])

  useEffect(() => {
    if (profile === undefined) return
    if (shopping) {
      document.title = 'Shop · ByteBay'
      return
    }
    const route = profile ? '/dashboard' : path === '/register' ? '/register' : '/login'
    navigate(route, true)
    const title = profile ? 'Dashboard' : route === '/register' ? 'Create account' : 'Sign in'
    document.title = title + ' · ByteBay' + (admin ? ' Admin' : '')
  }, [path, profile, navigate, admin, shopping])

  useEffect(() => {
    if (!profile || busy) return
    const refresh = () => { if (document.visibilityState === 'visible') check() }
    const timer = setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [profile, check, busy])

  async function logout() {
    resume.current = null
    setBackup(null)
    version.current++
    setBusy(true)
    setError('')
    try {
      await authRequest(client, 'logout')
      setProfile(null)
    } catch (err) {
      if (err.status === 401) setProfile(null)
      else setError('We couldn’t confirm sign-out. Try again before leaving this device.')
    } finally {
      setBusy(false)
    }
  }

  const theme = <button className="account-theme" aria-label={dark ? 'Light mode' : 'Dark mode'}
    onClick={() => setDark(!dark)}>{dark ? <Sun size={19}/> : <Moon size={19}/>}</button>
  const shopLink = Storefront && <button className="dash-action" onClick={() => {
    resume.current = null
    navigate('/shop')
  }}>Shop</button>
  if (profile && (profile.emailVerified === false || (admin && profile.staff && !profile.mfaVerified) || backup?.sub === profile.sub)) {
    return <main className="account-shell">
      <Hardware admin={admin}/>
      <div className="account-content">
        <header><Brand/>{theme}</header>
        <SecurityGate client={client} profile={profile} key={profile.sub}
          refresh={() => check(true)} logout={logout} sessionError={error}
          backup={backup?.sub === profile.sub ? backup.key : null}
          saveBackup={key => setBackup(key ? { sub: profile.sub, key } : null)}/>
      </div>
    </main>
  }
  if (shopping && profile !== undefined) return (
    <Session.Provider value={{ client, profile, check }}>
      <Storefront key={profile?.sub || 'guest'} brand={<Brand/>} theme={theme}
        accountError={error} dashboard={() => navigate('/dashboard')}
        initial={resume.current} signIn={state => { resume.current = state; navigate('/login') }}/>
    </Session.Provider>
  )
  if (!profile) {
    return (
      <main className="account-shell">
        <Hardware admin={admin}/>
        <div className="account-content">
          <header><Brand/>{shopLink}{theme}</header>
          {profile === undefined ? <div role="status" aria-label="Checking session"><LoaderCircle className="account-spin"/></div>
            : <AccountForm client={client} register={path === '/register'} navigate={navigate}
                sessionError={error} clearSessionError={() => setError('')}
                onLogin={() => check(true)}/>}
        </div>
      </main>
    )
  }

  const permitted = !admin || profile.inventorySellers.length > 0
  return (
    <div className="mx-auto max-w-6xl px-4 pb-14 sm:px-8">
      <header className="account-header">
        <Brand/>
        <span className="account-name">{profile.displayName}</span>
        {shopLink}
        {theme}
        <button className="account-exit" onClick={logout} disabled={busy}><LogOut size={16}/>Sign out</button>
      </header>
      {error && <p className="account-error" role="alert">{error}</p>}
      <main>
        {permitted ? <Session.Provider value={{ client, profile, check }}>
          <Dashboard key={profile.sub}/>
        </Session.Provider> : <div className="account-form access-check">
          <ShieldCheck size={32}/>
          <h1>Staff access required</h1>
          <p>You’re signed in as {profile.email}. Ask your manager to give this account inventory access.</p>
          <button className="account-primary" disabled={busy} onClick={async () => {
            setBusy(true)
            await check()
            setBusy(false)
          }}>{busy ? 'Checking…' : 'Check access again'}</button>
        </div>}
      </main>
    </div>
  )
}
