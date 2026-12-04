import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { roleInfo, useAuth } from '../../context/AuthContext';
import Button from '../ui/Button';
import Icon from '../ui/Icon';
import type { IconName } from '../ui/Icon';

type NavItem = { to: string; label: string; icon: IconName; section?: string };
const client: NavItem[] = [
  { to: '/notifications', label: 'Уведомления', icon: 'file' },
  { to: '/client', label: 'Обзор', icon: 'grid', section: 'overview' },
  { to: '/client?section=vehicles', label: 'Автомобили', icon: 'car', section: 'vehicles' },
  {
    to: '/client?section=appointments',
    label: 'Записи',
    icon: 'calendar',
    section: 'appointments',
  },
  { to: '/client?section=orders', label: 'Заказы', icon: 'file', section: 'orders' },
  { to: '/client?section=history', label: 'История', icon: 'file', section: 'history' },
  { to: '/client?section=profile', label: 'Профиль', icon: 'user', section: 'profile' },
];
const reception: NavItem[] = [
  { to: '/master', label: 'Записи клиентов', icon: 'calendar', section: 'appointments' },
  { to: '/master?section=orders', label: 'Заказы', icon: 'file', section: 'orders' },
  { to: '/inventory', label: 'Склад', icon: 'tool' },
];
const admin: NavItem[] = [
  { to: '/inventory', label: 'Склад', icon: 'tool' },
  { to: '/reports', label: 'Статистика', icon: 'grid' },
  { to: '/admin', label: 'Услуги', icon: 'tool', section: 'services' },
  { to: '/admin?section=staff', label: 'Сотрудники', icon: 'user', section: 'staff' },
  { to: '/master', label: 'Приёмка', icon: 'calendar' },
];

export default function Header({ workspace }: { workspace: boolean }) {
  const { user, restoring, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toggle = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState('');
  const current = location.pathname + location.search;
  const isOpen = menu === current;
  const role = user ? roleInfo[user.role] : undefined;
  let items: NavItem[] = [{ to: '/', label: 'Главная', icon: 'home' }];
  if (user && workspace) {
    const roleItems =
      user.role === 'manager'
        ? [{ to: '/reports', label: 'Статистика', icon: 'grid' } as const]
        : user.role === 'client'
          ? client
          : user.role === 'mechanic'
            ? [{ to: '/mechanic', label: 'Мои работы', icon: 'tool' } as const]
            : user.role === 'master'
              ? reception
              : location.pathname === '/master'
                ? [
                    ...reception,
                    { to: '/admin', label: 'Администрирование', icon: 'grid' } as const,
                  ]
                : admin;
    const profile =
      user.role === 'client' ? [] : [{ to: '/profile', label: 'Профиль', icon: 'user' } as const];
    items = [...roleItems, ...profile, ...items];
  } else if (role) {
    items.push({ to: role.homePath, label: 'Открыть кабинет', icon: 'grid' });
  } else if (!restoring) {
    items.push(
      { to: '/login', label: 'Войти', icon: 'user' },
      { to: '/register', label: 'Регистрация', icon: 'arrow' },
    );
  }

  return (
    <header
      className={workspace ? 'workspace-nav' : 'public-header'}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) {
          setMenu('');
          toggle.current?.focus();
        }
      }}
    >
      <Link className="brand" to="/" onClick={() => setMenu('')}>
        <span className="brand-mark">
          <Icon name="car" />
        </span>
        Автосервис-АСА
      </Link>
      <Button
        ref={toggle}
        className="menu-toggle"
        variant="outline"
        aria-label={isOpen ? 'Закрыть меню' : 'Открыть меню'}
        aria-expanded={isOpen}
        aria-controls="primary-nav"
        onClick={() => setMenu(isOpen ? '' : current)}
      >
        <Icon name={isOpen ? 'close' : 'menu'} />
      </Button>
      <nav
        id="primary-nav"
        className={isOpen ? 'primary-nav is-open' : 'primary-nav'}
        aria-label="Основная навигация"
      >
        {items.map((item) => {
          const path = item.to.split('?')[0];
          const defaultSection =
            path === '/client' ? 'overview' : path === '/master' ? 'appointments' : 'services';
          const section = new URLSearchParams(location.search).get('section') ?? defaultSection;
          const active =
            (location.pathname === path && (!item.section || section === item.section)) ||
            (user?.role === 'client' &&
              location.pathname === '/profile' &&
              item.section === 'profile');
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              onClick={() => setMenu('')}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          );
        })}
        {user && location.pathname !== '/' && (
          <Button
            className="sign-out"
            variant="outline"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
          >
            <Icon name="exit" />
            Выйти
          </Button>
        )}
      </nav>
    </header>
  );
}
