import { groupServices } from '../features/client/serviceGroups';
import { Link } from 'react-router';
import { bookingApi } from '../api/booking';
import ApiListStatus from '../components/ui/ApiListStatus';
import Card from '../components/ui/Card';
import Icon from '../components/ui/Icon';
import { roleInfo, useAuth } from '../context/AuthContext';
import { useApiList } from '../hooks/useApiList';
import workshop from '../assets/workshop.jpg';
import './HomePage.css';

const bookingPath = '/client?section=appointments&new=1';

export default function HomePage() {
  const { user, restoring } = useAuth();
  const catalog = useApiList(bookingApi.listServices);
  const groups = groupServices(catalog.items);
  const target =
    user?.role === 'client' ? bookingPath : user ? roleInfo[user.role].homePath : '/login';

  return (
    <div className="public-home">
      <section className="service-hero">
        <div className="service-hero-copy">
          <h1>Автосервис-АСА</h1>
          <p className="service-hero-lead">Запись в сервис и ход работ онлайн</p>
          <p>
            Выберите услугу, запишитесь на удобное время и следите за работами в личном кабинете.
          </p>
          {!restoring && (
            <div className="hero-actions">
              <Link
                className="ui-button ui-button--primary"
                to={target}
                state={{ from: bookingPath }}
              >
                {user && user.role !== 'client' ? 'Открыть кабинет' : 'Записаться на обслуживание'}{' '}
                <Icon name="arrow" />
              </Link>
              {user?.role === 'client' && (
                <Link className="ui-button ui-button--outline" to="/client">
                  Личный кабинет
                </Link>
              )}
              {!user && (
                <Link className="ui-button ui-button--outline" to="/register">
                  Создать аккаунт
                </Link>
              )}
            </div>
          )}
        </div>
        <img
          src={workshop}
          width="1536"
          height="1024"
          alt="Иллюстрация автомобиля в сервисной зоне"
          fetchPriority="high"
        />
      </section>
      <section className="public-section" aria-labelledby="public-catalog">
        <div>
          <h2 id="public-catalog">Услуги автосервиса</h2>
          <p className="home-section-intro">Актуальные цены и продолжительность обслуживания.</p>
        </div>
        <ApiListStatus {...catalog} />
        {!catalog.loading &&
          !catalog.error &&
          (groups.length ? (
            <div className="catalog-groups">
              {groups.map((group) => (
                <section key={group.id ?? 'none'}>
                  <h3>{group.name}</h3>
                  <div className="public-grid">
                    {group.services.map((service) => (
                      <Card key={service.id}>
                        <div className="home-icon">
                          <Icon name="tool" />
                        </div>
                        <h3>{service.name}</h3>
                        <p>{service.description}</p>
                        <div className="home-service-meta">
                          <strong>{service.price.toLocaleString('ru-RU')} ₽</strong>
                          <span>{service.durationMinutes} мин.</span>
                        </div>
                      </Card>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <p className="empty-state">Сейчас нет услуг, доступных для записи.</p>
          ))}
      </section>
      <section className="public-section">
        <h2>Всё об обслуживании в одном месте</h2>
        <div className="public-grid home-benefits">
          <Card>
            <Icon name="calendar" />
            <h3>Запись онлайн</h3>
            <p>Свободное время и посты обслуживания видны при бронировании.</p>
          </Card>
          <Card>
            <Icon name="tool" />
            <h3>Ход работ</h3>
            <p>В заказе видны его статус, работы, запчасти и стоимость.</p>
          </Card>
          <Card>
            <Icon name="file" />
            <h3>История обслуживания</h3>
            <p>Завершённые заказы и прикреплённые документы доступны в кабинете.</p>
          </Card>
        </div>
      </section>
    </div>
  );
}
