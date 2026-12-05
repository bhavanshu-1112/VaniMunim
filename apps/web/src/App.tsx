import { APP_NAME } from '@vanimunim/shared';

export function App() {
  return (
    <div>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <main id="main-content">
        <h1>{APP_NAME}</h1>
        <p>Voice-first Kirana &amp; MSME assistant initializing.</p>
      </main>
    </div>
  );
}
