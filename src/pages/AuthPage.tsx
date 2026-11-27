import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { BugIcon } from '../components/BugIcon';
import { TileVisual } from '../components/HexTile';
import { LogoMark } from '../components/LogoMark';
import { useToast } from '../toast';

// Sign-in by email (CheckfireGames API): step 1 sends one email with a
// 6-digit code and a link; step 2 takes the code. "register" only adds
// the display-name field, claimed for a new account when it is free.
type Mode = 'login' | 'register';

export default function AuthPage({ mode }: { mode: Mode }) {
  const { user, requestCode, verifyCode } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? '/lobby';
  const isRegister = mode === 'register';

  useEffect(() => {
    if (user) navigate(from, { replace: true });
  }, [user, from, navigate]);

  const message = (caught: unknown, fallback: string) =>
    caught instanceof ApiError && caught.message ? caught.message : fallback;

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await requestCode(email, isRegister ? displayName : undefined);
      setSent(true);
      setCode('');
    } catch (caught) {
      setError(message(caught, 'Could not send the sign-in e-mail. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await verifyCode(email, code);
      toast('Welcome to the swarm.', 'success');
      navigate(from, { replace: true });
    } catch (caught) {
      setError(message(caught, 'That code did not work. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <aside className="auth-aside">
          <div className="auth-aside-top">
            <span className="auth-seal">
              <LogoMark size={48} />
            </span>
            <div>
              <div className="eyebrow">BugSwarm</div>
              <h1>{isRegister ? 'Claim a seat at the table.' : 'Back to the swarm.'}</h1>
            </div>
          </div>

          <p className="auth-aside-copy">
            {isRegister
              ? 'An account keeps your rating, your match history and your place on the leaderboard. It is your Checkfire Games account: no password, just your e-mail.'
              : 'Sign in with your e-mail to reach your tables, your rating and everyone waiting in the lobby.'}
          </p>

          <div className="auth-benefits">
            <div className="auth-benefit">
              <span className="benefit-icon">
                <BugIcon bug="queen" size={22} />
              </span>
              <div>
                <strong>Rated games</strong>
                <span>Every game against a player counts, from a 1500 start.</span>
              </div>
            </div>
            <div className="auth-benefit">
              <span className="benefit-icon">
                <BugIcon bug="ant" size={22} />
              </span>
              <div>
                <strong>Tables that wait</strong>
                <span>Games persist when you close the tab or lose signal.</span>
              </div>
            </div>
            <div className="auth-benefit">
              <span className="benefit-icon">
                <BugIcon bug="beetle" size={22} />
              </span>
              <div>
                <strong>Private invite codes</strong>
                <span>Open a table for exactly one friend, no lobby required.</span>
              </div>
            </div>
          </div>

          <div className="auth-tiles" aria-hidden="true">
            <div className="auth-tile auth-tile-one">
              <TileVisual owner="white" bug="ladybug" size={72} />
            </div>
            <div className="auth-tile auth-tile-two">
              <TileVisual owner="black" bug="mosquito" size={64} />
            </div>
            <div className="auth-tile auth-tile-three">
              <TileVisual owner="white" bug="grasshopper" size={58} />
            </div>
          </div>
        </aside>

        <div className="auth-card panel">
          <div className="auth-card-head">
            <div className="eyebrow">{isRegister ? 'New account' : 'Welcome back'}</div>
            <h2>{sent ? 'Check your e-mail' : isRegister ? 'Create your account' : 'Sign in'}</h2>
            <p>
              {sent
                ? `We sent a 6-digit code to ${email}. Type it below, or open the link in the e-mail.`
                : 'We e-mail you a code. No password needed.'}
            </p>
          </div>

          {error ? <div className="form-error">{error}</div> : null}

          {!sent ? (
            <form className="auth-form" onSubmit={(event) => void send(event)}>
              <label className="field">
                <span className="field-label">E-mail</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  autoFocus
                  required
                  maxLength={200}
                  placeholder="you@example.com"
                  aria-invalid={Boolean(error)}
                />
                <span className="field-hint">Never shown to other players.</span>
              </label>

              {isRegister ? (
                <label className="field">
                  <span className="field-label">Display name (optional)</span>
                  <input
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    autoComplete="nickname"
                    maxLength={40}
                    placeholder="QueenOfSix"
                  />
                  <span className="field-hint">
                    Up to 40 characters: letters, numbers, spaces and . _ - &apos;. You can change it later.
                  </span>
                </label>
              ) : null}

              <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
                {busy ? 'Sending…' : 'E-mail me a code'}
              </button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={(event) => void confirm(event)}>
              <label className="field">
                <span className="field-label">Sign-in code</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/[^0-9]/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  pattern="[0-9]{6}"
                  placeholder="123456"
                  aria-invalid={Boolean(error)}
                />
                <span className="field-hint">The code works for 15 minutes.</span>
              </label>
              <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy || code.length !== 6}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-block"
                onClick={() => {
                  setSent(false);
                  setError(null);
                }}
                disabled={busy}
              >
                Use a different e-mail
              </button>
            </form>
          )}

          <div className="auth-switch">
            {isRegister ? (
              <>
                Already have an account? <Link to="/login">Sign in</Link>
              </>
            ) : (
              <>
                New to the swarm? <Link to="/register">Create an account</Link>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
