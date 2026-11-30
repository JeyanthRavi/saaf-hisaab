import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

class AppBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <main style={{ padding: '3rem', fontFamily: 'system-ui', maxWidth: 680, margin: 'auto' }}><h1>Let’s reopen your notebook.</h1><p>Something interrupted this page. Your saved entries have not been cleared.</p><button onClick={() => window.location.reload()}>Reload Saaf Hisaab</button></main>;
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><AppBoundary><App /></AppBoundary></React.StrictMode>);
