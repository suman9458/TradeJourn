import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { ErrorBoundary } from './components/ErrorBoundary';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary
      fullScreen
      title="TradeJourn Encountered a Problem"
      fallbackMessage="We hit an unexpected display error. Reload the page to continue safely."
    >
      <App />
    </ErrorBoundary>
  </StrictMode>
);
