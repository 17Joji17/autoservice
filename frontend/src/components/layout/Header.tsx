import { Link, NavLink, useNavigate } from 'react-router';
import { roleInfo, useAuth } from '../../context/AuthContext';
import Button from '../ui/Button';

function Header() {
  const { user, restoring, logout } = useAuth();
  const navigate = useNavigate();
  const navigation = [{ path: '/', name: 'Главная' }];

  if (user) {
    const { homePath, label } = roleInfo[user.role];
    navigation.push({ path: homePath, name: label });
    if (user.role === 'admin') navigation.push({ path: '/master', name: 'Мастер-приёмщик' });
    navigation.push({ path: '/profile', name: 'Профиль' });
  } else if (!restoring) {
    navigation.push({ path: '/login', name: 'Вход' }, { path: '/register', name: 'Регистрация' });
  }

  return (
    <header className="header">
      <div className="container header-content">
        <Link to="/" className="brand">
          Автосервис-АСА
        </Link>

        <span>Система управления автосервисом</span>
      </div>

      <nav className="container nav" aria-label="Основная навигация">
        {navigation.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === '/'}
            className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}
          >
            {item.name}
          </NavLink>
        ))}
        {user && (
          <Button
            variant="secondary"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
          >
            Выйти
          </Button>
        )}
      </nav>
    </header>
  );
}

export default Header;
