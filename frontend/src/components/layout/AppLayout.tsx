import NotificationNotice from '../../features/client/NotificationNotice';
import { Link, Outlet, useLocation } from 'react-router';
import { roleInfo, useAuth } from '../../context/AuthContext';
import Avatar from '../ui/Avatar';
import Header from './Header';
import Footer from './Footer';

export default function AppLayout() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const workspace = Boolean(
    user &&
    [
      '/client',
      '/master',
      '/mechanic',
      '/admin',
      '/profile',
      '/inventory',
      '/reports',
      '/notifications',
    ].includes(pathname),
  );
  const layoutClass = workspace ? 'app-workspace' : 'app-public';
  return (
    <div className={`app ${layoutClass}${pathname === '/' ? ' app-home' : ''}`}>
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
              <Avatar name={user.name} />
              <span className="workspace-user-name">{user.name}</span>
            </Link>
          </div>
        )}
        <main id="main-content" className="main-content" tabIndex={-1}>
          {workspace && user?.role === 'client' && <NotificationNotice />}
          <Outlet />
        </main>
        <Footer />
      </div>
    </div>
  );
}
