import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { SocketAudienceProvider } from '../context/SocketContext.jsx';
import VendorAppRoutes from './routes/VendorAppRoutes.jsx';
import '../styles/index.css';
import './styles/vendor-theme.css'; // keep last so it wins over every older stylesheet

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <SocketAudienceProvider audience="vendor">
          <App>
            <VendorAppRoutes />
          </App>
        </SocketAudienceProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
