import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import { arrive } from './lib/boot';
import { GoogleOAuthProvider } from '@react-oauth/google';

// Your Client ID
const clientId = "18571435798-8d935d3u3s4vqlg39gslfhr09oa3g6b5.apps.googleusercontent.com";

arrive('code');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <GoogleOAuthProvider clientId={clientId}>
      <App />
    </GoogleOAuthProvider>
  </React.StrictMode>,
);