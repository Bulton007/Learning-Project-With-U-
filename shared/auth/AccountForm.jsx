import { useState } from 'react'
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react'
import { authRequest, messageFor } from './client'

export function Field({ label, icon: Icon, children, ...props }) {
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
  const [recover, setRecover] = useState(false)
  const [show, setShow] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [email, setEmail] = useState('')

  if (recover && !register) return <PasswordReset client={client} email={email} setEmail={setEmail} back={done => {
    setRecover(false)
    setError('')
    setNotice(done ? 'Password updated. Sign in with your new password.' : '')
  }}/>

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
      {!register && <button className="account-link" type="button" disabled={pending}
        onClick={() => { clearSessionError(); setShow(false); setRecover(true) }}>Forgot password?</button>}
      <p className="account-switch">{register ? 'Already have an account?' : 'New to ByteBay?'}{' '}
        <a href={register ? '/login' : '/register'} onClick={switchPage}>{register ? 'Sign in' : 'Create account'}</a>
      </p>
    </div>
  )
}

function PasswordReset({ client, email, setEmail, back }) {
  const [sent, setSent] = useState(false)
  const [pending, wait] = useState(false)
  const [error, report] = useState('')
  const [notice, notify] = useState('')
  async function request(path, body) {
    if (pending) return
    wait(true)
    report('')
    notify('')
    try {
      await authRequest(client, path, body)
      if (path === 'reset') return back(true)
      setSent(true)
      notify('If the account is eligible, a code is on its way. It expires in 10 minutes.')
    } catch (err) {
      report(err.status === 400 && sent ? 'Check the code and new password. Request a new code if yours expired.' : messageFor(err))
    } finally { wait(false) }
  }

  function submit(event) {
    event.preventDefault()
    if (!sent) return request('forgot', { email: email.trim() })
    const data = new FormData(event.currentTarget)
    const password = data.get('password')
    if (!password.trim() || password !== data.get('confirmation')) return report('Enter matching passwords.')
    request('reset', { email: email.trim(), code: data.get('code'), password })
  }
  return <div className="account-form">
    <div className="account-eyebrow"><LockKeyhole size={16}/>Account recovery</div>
    <h1>{sent ? 'Reset password' : 'Forgot password?'}</h1>
    <p>{sent ? 'Check the inbox for ' + email.trim() + '.' : 'Enter the email you use to sign in to ByteBay.'}</p>
    <form onSubmit={submit} key={String(sent)}>
      {sent ? <>
        <Field name="code" label="Email code" icon={Mail} pattern="[0-9]{8}" inputMode="numeric"
          placeholder="8 digits" maxLength={8} autoComplete="one-time-code"/>
        <Field name="password" label="New password" type="password" icon={LockKeyhole}
          autoComplete="new-password" minLength={15} maxLength={128} placeholder="At least 15 characters"/>
        <Field name="confirmation" label="Confirm new password" type="password" icon={LockKeyhole}
          autoComplete="new-password" minLength={15} maxLength={128}/>
        <small>Changing your password signs you out on all devices.</small>
      </> : <Field name="email" label="Email address" icon={Mail} type="email" maxLength={320}
        autoComplete="username" value={email} onChange={event => setEmail(event.target.value)}/>}
      {notice && <p className="account-notice" role="status">{notice}</p>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <button className="account-primary" disabled={pending}>{pending ? 'Please wait…' : sent ? 'Reset password' : 'Send reset code'}</button>
    </form>
    {sent && <button className="account-link" disabled={pending} onClick={() => request('forgot', { email: email.trim() })}>Resend code</button>}
    <button className="account-link" disabled={pending} onClick={() => back(false)}>Back to sign in</button>
  </div>
}
