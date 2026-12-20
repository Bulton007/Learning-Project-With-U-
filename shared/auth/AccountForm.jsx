import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react'
import { authRequest, messageFor } from './client'

function Field({ label, icon: Icon, children, ...props }) {
  return (
    <div className="account-field">
      <label htmlFor={props.name}>{label}</label>
      <div>
        <Icon size={18} aria-hidden="true" />
        <input id={props.name} required {...props} />
        {children}
      </div>
    </div>
  )
}

export default function AccountForm({ client, register, navigate, onLogin, sessionError, clearSessionError }) {
  const admin = client === 'admin'
  const [show, setShow] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [email, setEmail] = useState('')

  function switchPage(event) {
    event.preventDefault()
    if (pending) return
    setError('')
    clearSessionError()
    setNotice('')
    setShow(false)
    navigate(register ? '/login' : '/register')
  }

  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    const credentials = { email: email.trim(), password: form.get('password') }
    clearSessionError()
    setNotice('')
    setError('')
    if (!credentials.password.trim()) return setError('Enter your password.')
    if (register) {
      credentials.displayName = form.get('displayName').trim()
      if (!credentials.displayName) return setError('Enter your name.')
      if (credentials.password !== form.get('confirmation')) return setError('Passwords don’t match.')
    }
    setPending(true)
    try {
      if (register) {
        await authRequest(client, 'register', credentials)
        setShow(false)
        setNotice('Sign in to continue. If you already had an account, use your original password.')
        navigate('/login', true)
      } else {
        await authRequest(client, 'browser', credentials)
        await onLogin()
      }
    } catch (err) {
      setError(messageFor(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <div className={register ? "account-form registering" : "account-form"}>
      <div className="account-eyebrow">{admin ? <ShieldCheck size={16}/> : <UserRound size={16}/>}
        {admin ? 'Staff portal' : 'Customer account'}
      </div>
      <h1>{register ? 'Create an account' : 'Welcome back'}</h1>
      <p>{admin
        ? (register ? 'Create a ByteBay account, then ask your manager for inventory access.' : 'Sign in with your ByteBay account to manage stock.')
        : (register ? 'Save your builds and keep track of your orders.' : 'Sign in to see your orders and saved gear.')}</p>
      <form key={register ? 'register' : 'login'} onSubmit={submit}>
        {register && <Field icon={UserRound} label="Full name" name="displayName" autoComplete="name"
          placeholder="Your full name" maxLength={128}/>}
        <Field icon={Mail} label="Email address" type="email" name="email" autoComplete="username"
          placeholder={admin ? 'you@company.com' : 'you@example.com'} maxLength={320}
          value={email} onChange={e => setEmail(e.target.value)} />
        <Field icon={LockKeyhole} label="Password" name="password" type={show ? 'text' : 'password'}
          placeholder={register ? 'At least 15 characters' : 'Enter your password'}
          autoComplete={register ? 'new-password' : 'current-password'} maxLength={128}
          minLength={register ? 15 : 1} aria-describedby={register ? 'password-rule' : undefined}>
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
            {show ? <EyeOff size={19}/> : <Eye size={19}/>}
          </button>
        </Field>
        {register && <>
          <small id="password-rule">Use 15–128 characters. A passphrase works well.</small>
          <Field icon={LockKeyhole} label="Confirm password" name="confirmation" type={show ? 'text' : 'password'}
            placeholder="Repeat your password" autoComplete="new-password" maxLength={128}/>
        </>}
        {notice && <p className="account-notice" role="status">{notice}</p>}
        {(error || sessionError) && <p className="account-error" role="alert">{error || sessionError}</p>}
        <button className="account-primary" disabled={pending}>
          {pending ? <><LoaderCircle className="account-spin" size={19}/>Please wait</>
            : <>{register ? 'Create account' : 'Sign in'}<ArrowRight size={19}/></>}
        </button>
      </form>
      <p className="account-switch">{register ? 'Already have an account?' : 'New to ByteBay?'}{' '}
        <a href={register ? '/login' : '/register'} onClick={switchPage}>{register ? 'Sign in' : 'Create account'}</a>
      </p>
    </div>
  )
}
