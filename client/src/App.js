import './App.css';
import './i18n'; // Import i18n configuration
import React from 'react';
import { createRoot } from 'react-dom/client';
import registerServiceWorker from './registerServiceWorker';
import reportWebVitals from './reportWebVitals';
import { createTheme, ThemeProvider } from '@mui/material';
import { Provider } from 'react-redux';
import { AdminPage, RequireCurator } from './components/Admin';
import { CurationPreview } from './components/Admin/CurationPreview';
import { DashboardPage } from './components/Dashboard';
import { AboutPage } from './components/About';
import { DatabasePage } from './components/Database';
import { DocumentationPage } from './components/Documentation';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { store } from './stores/store.js';
import { IndexedDBProvider } from './context/IndexedDBContext';
import { HomePage } from './components/Home';

const theme = createTheme({
  palette: {
    primary: {
      main: '#1fbbd3',
    },
  },
  typography: {
    fontFamily: [
      'Montserrat',
      '-apple-system',
      'BlinkMacSystemFont',
      '"Segoe UI"',
      '"Roboto"',
      '"Oxygen"',
      '"Ubuntu"',
      '"Cantarell"',
      '"Fira Sans"',
      '"Droid Sans"',
      '"Helvetica Neue"',
      'sans-serif',
    ].join(','),
  },
});

const container = document.getElementById('root');
const root = createRoot(container);

root.render(
  <React.StrictMode>
    <HashRouter>
      <Provider store={store}>
        <ThemeProvider theme={theme}>
          <IndexedDBProvider>
            <div className="App">
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                {/* The admin dashboard can rewrite the databases, so it is behind a
                    curator sign-in. The server gates the endpoints themselves;
                    this keeps the page from loading for visitors who cannot use it. */}
                <Route
                  path="/admin"
                  element={
                    <RequireCurator>
                      <AdminPage />
                    </RequireCurator>
                  }
                />
                {/* Layout mock-up for the curation dashboard, behind the same
                    sign-in as /admin. Mock data only; remove once the real
                    page replaces it. */}
                <Route
                  path="/curation-preview"
                  element={
                    <RequireCurator>
                      <CurationPreview />
                    </RequireCurator>
                  }
                />
                <Route path="/about" element={<AboutPage />} />
                {/* The /team route intentionally uses AboutPage as its element */}
                <Route path="/team" element={<AboutPage />} />
                <Route path="/database" element={<DatabasePage />} />
                <Route path="/documentation" element={<DocumentationPage />} />
              </Routes>
            </div>
          </IndexedDBProvider>
        </ThemeProvider>
      </Provider>
    </HashRouter>
  </React.StrictMode>,
);

registerServiceWorker();

// If you want to start measuring performance in your app, you can pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
// Example usage:
// reportWebVitals(console.log);
reportWebVitals();
