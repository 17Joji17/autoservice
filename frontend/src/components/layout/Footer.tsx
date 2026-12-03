import { Link } from 'react-router';
import Icon from '../ui/Icon';

export default function Footer() {
  return (
    <footer className="footer">
      <Link className="brand footer-brand" to="/">
        <span className="brand-mark">
          <Icon name="car" />
        </span>
        Автосервис-АСА
      </Link>
      <p className="footer-description">
        Онлайн-запись на обслуживание и история работ по автомобилю.
      </p>
      <p className="footer-copyright">© {new Date().getFullYear()} Автосервис-АСА</p>
    </footer>
  );
}
