import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from './components/Icon.tsx';
import { SidePanel } from './components/SidePanel.tsx';
import { AppPage } from './pages/AppPage.tsx';
import { Home } from './pages/Home.tsx';
import { Profile } from './pages/Profile.tsx';
import { Watch } from './pages/Watch.tsx';
import { StoreProvider, useStore } from './store.tsx';

export function App() {
  return <StoreProvider><Shell /></StoreProvider>;
}

function Shell() {
  const { error, clearError, query, setQuery, library } = useStore();
  const [menu, setMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  // On a phone the menu covers the page, so close it after choosing something.
  useEffect(() => {
    if (window.matchMedia('(max-width: 760px)').matches) setMenu(false);
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && window.matchMedia('(max-width: 760px)').matches) setMenu(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const search = (q: string) => {
    setQuery(q);
    if (q && !/^\/($|app\/)/.test(pathname)) navigate('/');
  };

  return (
    <div className="shell">
      <header className={`topbar ${searching ? 'searching' : ''}`}>
        <button className="icon-button" aria-label={menu ? 'Close the folder menu' : 'Open the folder menu'} aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="menu" /></button>
        <Link className="wordmark" to="/" onClick={() => setQuery('')}>Stash</Link>
        <div className="topbar-end">
          <label className="search"><Icon name="search" /><input type="search" aria-label="Search your videos" placeholder="Search your videos" value={query} onChange={(e) => search(e.target.value)} /></label>
          <button className="icon-button search-toggle" aria-label="Search your videos" aria-expanded={searching} onClick={() => { setSearching(!searching); setQuery(''); }}><Icon name="search" /></button>
          <Link className="avatar" to="/profile" aria-label="Your profile"><Icon name="person" /></Link>
        </div>
      </header>
      <div className="body">
        {menu && <><SidePanel onClose={() => setMenu(false)} /><button className="scrim" tabIndex={-1} aria-label="Close the folder menu" onClick={() => setMenu(false)} /></>}
        <main>
          {error && <div className="problem" role="alert"><span>{error}</span><button className="text-button" onClick={clearError}>Dismiss</button></div>}
          {library && (
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/app/:app/:folder?" element={<AppPage />} />
              <Route path="/watch/:id" element={<Watch />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          )}
        </main>
      </div>
    </div>
  );
}
