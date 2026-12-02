import { Link } from 'react-router';
import { roleInfo, useAuth } from '../../context/AuthContext';
import Icon from '../ui/Icon';

export default function Footer({ compact }: { compact: boolean }) {
  const { user, restoring } = useAuth();

  return (
    <footer className={compact ? 'footer footer-compact' : 'footer'}>
      <div className="footer-main">
        <div>
          <Link className="brand footer-brand" to="/">
            <span className="brand-mark">
              <Icon name="car" />
            </span>
            Автосервис-АСА
          </Link>
          {!compact && <p>Запись на обслуживание и отслеживание работ по автомобилю.</p>}
        </div>
        <nav className="footer-nav" aria-label="Навигация в подвале">
          <Link to="/">Главная</Link>
          {user ? (
            <>
              <Link to={roleInfo[user.role].homePath}>Кабинет</Link>
              <Link to="/profile">Профиль</Link>
            </>
          ) : (
            !restoring && (
              <>
                <Link to="/login">Войти</Link>
                <Link to="/register">Регистрация</Link>
              </>
            )
          )}
        </nav>
      </div>
      <p className="footer-copyright">© {new Date().getFullYear()} Автосервис-АСА</p>
    </footer>
  );
}
