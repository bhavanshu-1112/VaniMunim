import { useState, type FormEvent } from 'react';
import { loginWithPin, type AuthUser } from '../api/client.js';

const DEMO_PIN_SHORTCUTS =
  import.meta.env.VITE_ENABLE_DEMO_DRAWER === 'true' ||
  (typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('demo') === '1');

interface LoginViewProps {
  onSuccess: (user: AuthUser) => void;
}

export function LoginView({ onSuccess }: LoginViewProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const user = await loginWithPin(pin);
      onSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid PIN');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="card"
      aria-labelledby="login-heading"
      style={{ maxWidth: 440, margin: '2rem auto' }}
    >
      <h1 id="login-heading">VaniMunim Sign In</h1>
      <p>Enter your merchant PIN to open the voice counter or owner approval console.</p>
      <form onSubmit={(e) => void handleSubmit(e)}>
        <div style={{ marginBottom: '0.75rem' }}>
          <label
            htmlFor="merchant-pin"
            style={{ display: 'block', fontWeight: 600, marginBottom: 4 }}
          >
            Merchant PIN
          </label>
          <input
            id="merchant-pin"
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            className="text-input"
            style={{ width: '100%' }}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            required
          />
        </div>
        {error && (
          <p role="alert" style={{ color: 'var(--danger)', fontWeight: 600 }}>
            {error}
          </p>
        )}
        <div className="proposal-actions">
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
          {DEMO_PIN_SHORTCUTS && (
            <>
              <button type="button" className="btn" onClick={() => setPin('1234')}>
                Fill Shopkeeper PIN (1234)
              </button>
              <button type="button" className="btn" onClick={() => setPin('9999')}>
                Fill Owner PIN (9999)
              </button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}
