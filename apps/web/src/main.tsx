import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './main.css';

const root = document.getElementById('root');
if (!root) throw new Error('missing #root');
createRoot(root).render(
  <StrictMode>
    <main>
      <h1>ZeroLuck</h1>
      <p>No dice. No luck. Just skill.</p>
      <p className="status">Nine Men&apos;s Morris is in development.</p>
      <a href="https://github.com/Nemu-x/ZeroLuck">Follow the work on GitHub</a>
    </main>
  </StrictMode>,
);
