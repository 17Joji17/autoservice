import { Link, Outlet, useLocation } from 'react-router';
import { roleInfo, useAuth } from '../../context/AuthContext';
import Header from './Header';
import Footer from './Footer';

export default function AppLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const workspace = Boolean(
    user && ['/client', '/master', '/mechanic', '/admin', '/profile'].includes(pathname),
  );
  return (
    <div className={workspace ? 'app app-workspace' : 'app app-public'}>
      <a className="skip-link" href="#main-content">
        К содержимому
      </a>
      <Header workspace={workspace} />
      <div className="app-content">
        {workspace && user && (
          <div className="workspace-topbar">
            <span className="workspace-role" title={roleInfo[user.role].label}>
              {roleInfo[user.role].label}
            </span>
            <Link to="/profile" title={user.name}>
              <span className="user-avatar" aria-hidden="true">
                {Array.from(user.name.trim())[0]?.toLocaleUpperCase('ru-RU')}
              </span>
              <span className="workspace-user-name">{user.name}</span>
            </Link>
          </div>
        )}
        <main id="main-content" className="main-content" tabIndex={-1}>
          <Outlet />
        </main>
        <Footer compact={workspace} />
      </div>
    </div>
  );
}
