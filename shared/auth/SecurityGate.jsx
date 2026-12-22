import { useState } from 'react'
import { KeyRound, Mail, ShieldCheck } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Field } from './AccountForm'
import { authRequest, messageFor } from './client'

export default function SecurityGate({ client, profile, refresh, logout, sessionError, backup, saveBackup }) {
  const [sent, markSent] = useState(false)
  const [recover, recoverDevice] = useState(false)
  const [secret, setSecret] = useState('')
  const [busy, wait] = useState(false)
  const [error, report] = useState('')
  const [recovered, markRecovered] = useState(false)
  const email = !profile.emailVerified || (!profile.mfaEnrolled && !profile.mailboxFresh && !secret)
  const setup = !email && !profile.mfaEnrolled && !secret
  const action = email ? sent ? 'email/verify' : 'email/send'
    : setup ? 'mfa/setup' : recover ? 'mfa/recover' : 'mfa/confirm'
  const titles = { 'email/send': 'Verify your email', 'email/verify': 'Check your inbox',
    'mfa/setup': 'Secure staff access', 'mfa/confirm': secret ? 'Pair your app' : 'Two-step sign-in',
    'mfa/recover': 'Lost your device?' }
  const labels = { 'email/send': 'Send email code', 'email/verify': 'Verify email',
    'mfa/setup': 'Set up authenticator', 'mfa/confirm': 'Confirm authenticator code',
    'mfa/recover': 'Remove lost authenticator' }

  async function run(path, code) {
    if (busy) return
    wait(true)
    report('')
    try {
      const data = await authRequest(client, path, code ? { code: code.trim() } : {})
      if (path === 'email/send') markSent(true)
      if (path === 'email/verify') { markSent(false); await refresh() }
      if (path === 'mfa/setup') setSecret(data.secret)
      if (path === 'mfa/confirm') {
        setSecret('')
        if (data.recoveryKey) saveBackup(data.recoveryKey)
        await refresh()
      }
      if (path === 'mfa/recover') markRecovered(true)
    } catch (err) {
      if (err.status === 401) return refresh()
      if (err.status === 403) {
        setSecret('')
        report('Setup expired or access changed. Check your email again or ask a manager.')
        await refresh()
      } else if (err.status === 400) report(recover ? 'Check the recovery key and try again.'
        : email ? 'Check the latest code or request a new one.' : 'Use a new code and check your phone’s clock.')
      else report(messageFor(err))
    } finally { wait(false) }
  }

  if (recovered) return <section className="account-form">
    <h1>Device removed</h1>
    <p>All sessions were closed. Sign in again and pair a new authenticator.</p>
    <button className="account-primary" onClick={refresh}>Back to sign in</button>
  </section>
  if (backup) return <section className="account-form">
    <div className="account-eyebrow"><ShieldCheck size={16}/>Authenticator connected</div>
    <h1>Save your recovery key</h1>
    <p>Keep this single-use key in a password manager. You’ll need it if you lose your authenticator. It won’t be shown again.</p>
    <code className="account-secret">{backup}</code>
    <button className="account-primary" onClick={() => saveBackup(null)}>I saved my key</button>
  </section>
  return <section className="account-form">
    <div className="account-eyebrow"><ShieldCheck size={16}/>Account security</div>
    <h1>{titles[action]}</h1>
    {email ? <p>{sent ? 'Enter the eight-digit code sent to ' + profile.email + '. It expires in 10 minutes.'
      : 'Confirm access to ' + profile.email + ' before continuing.'}</p>
      : recover ? <p>Enter your single-use recovery key. This removes your authenticator and signs you out everywhere. You’ll need to confirm your email before pairing a new device.</p>
      : <p>{setup ? 'Use an authenticator app on your phone to protect stock, orders and payments.'
        : secret ? 'Scan this QR code in your authenticator app, then enter its six-digit code.' : 'Enter the six-digit code from your authenticator app.'}</p>}
    {secret && <>
      <QRCodeSVG className="account-qr" title="Authenticator setup" size={212} marginSize={4}
        value={'otpauth://totp/ByteBay:' + encodeURIComponent(profile.email) + '?secret=' + secret + '&issuer=ByteBay&algorithm=SHA1&digits=6&period=30'}/>
      <details><summary>Enter a setup key instead</summary><code className="account-secret">{secret}</code></details>
    </>}
    <form key={action} onSubmit={event => {
      event.preventDefault()
      run(action, new FormData(event.currentTarget).get('code'))
    }}>
      {action === 'mfa/recover' ? <Field name="code" label="Recovery key" icon={KeyRound}
        autoComplete="off" autoCapitalize="none" maxLength={32} pattern="[A-Fa-f0-9]{32}" placeholder="32 characters"/>
        : (action === 'email/verify' || action === 'mfa/confirm') &&
        <Field name="code" className="account-code" label={email ? 'Email code' : 'Authenticator code'}
          icon={email ? Mail : KeyRound} inputMode="numeric" autoComplete="one-time-code"
          maxLength={email ? 8 : 6} pattern={email ? '[0-9]{8}' : '[0-9]{6}'} placeholder={email ? '8 digits' : '6 digits'}/>}
      {(error || sessionError) && <p className="account-error" role="alert">{error || sessionError}</p>}
      <button className="account-primary" disabled={busy}>{busy ? 'Please wait…' : labels[action]}</button>
    </form>
    {email && sent && <button className="account-link" disabled={busy} onClick={() => run('email/send')}>Resend code</button>}
    {!email && profile.mfaEnrolled && <button className="account-link" disabled={busy} onClick={() => {
      report(''); recoverDevice(!recover)
    }}>{recover ? 'Use authenticator' : 'Use recovery key'}</button>}
    <button className="account-link" disabled={busy} onClick={logout}>Sign out</button>
  </section>
}
