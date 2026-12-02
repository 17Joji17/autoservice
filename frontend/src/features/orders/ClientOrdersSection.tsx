import { useCallback, useState } from 'react';
import { ApiError } from '../../api/client';
import { ordersApi } from '../../api/orders';
import ApiListStatus from '../../components/ui/ApiListStatus';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { useAuth } from '../../context/AuthContext';
import { useApiList } from '../../hooks/useApiList';
import { usePendingAction } from '../../hooks/usePendingAction';
import { orderStatusLabels, receptionErrorMessage, workStatusLabels } from './receptionOrders';
import OrderPricingSummary from './OrderPricingSummary';
import OrderAttachmentList from './OrderAttachmentList';

import './ClientOrdersSection.css';

const formatPrice = (price: number) => `${price.toLocaleString('ru-RU')} ₽`;

function ClientOrdersSection() {
  const { user, withAuth } = useAuth();
  const [historyOnly, setHistoryOnly] = useState(false);
  const loadOrders = useCallback(
    (signal: AbortSignal) =>
      withAuth((token) => ordersApi.list(token, signal, historyOnly ? 'completed' : undefined)),
    [withAuth, historyOnly],
  );
  const orders = useApiList(loadOrders, receptionErrorMessage);
  const action = usePendingAction();
  const [error, setError] = useState('');
  const moscow = { timeZone: 'Europe/Moscow' };
  const clientOrders = orders.items.filter(
    (order) => order.clientId === user?.id && (!historyOnly || order.status === 'completed'),
  );

  function refreshOrder(id: number) {
    return action.run(async () => {
      setError('');
      try {
        const updated = await withAuth((token) => ordersApi.get(token, id));
        orders.setItems((items) => items.map((item) => (item.id === id ? updated : item)));
      } catch (reason) {
        setError(receptionErrorMessage(reason));
        if (reason instanceof ApiError && [403, 404].includes(reason.status)) orders.retry();
      }
    });
  }

  return (
    <section className="client-section">
      <div className="client-section-title">
        <h2>Мои заказы</h2>
      </div>

      <div className="client-order-filters">
        <Button
          variant={historyOnly ? 'secondary' : 'primary'}
          disabled={action.pending}
          onClick={() => setHistoryOnly(false)}
        >
          Все заказы
        </Button>
        <Button
          variant={historyOnly ? 'primary' : 'secondary'}
          disabled={action.pending}
          onClick={() => setHistoryOnly(true)}
        >
          История обслуживания
        </Button>
        <Button
          variant="secondary"
          disabled={orders.loading || action.pending}
          onClick={() => {
            setError('');
            orders.retry();
          }}
        >
          Обновить список
        </Button>
      </div>
      <ApiListStatus {...orders} disabled={action.pending} />
      {error && (
        <p className="form-message" role="alert">
          {error}
        </p>
      )}

      {orders.loading || orders.error ? null : clientOrders.length === 0 ? (
        <Card>
          <p>
            {historyOnly
              ? 'У вас пока нет завершённых заказов.'
              : 'У вас пока нет заказов на обслуживание.'}
          </p>
          {!historyOnly && (
            <p className="client-order-muted">
              Заказ появится здесь после его создания мастером-приёмщиком.
            </p>
          )}
        </Card>
      ) : (
        <div className="client-orders-list">
          {clientOrders.map((order) => {
            return (
              <Card key={order.id}>
                <div className="client-order">
                  <div className="client-order-heading">
                    <div>
                      <h3>Заказ №{order.id}</h3>
                      <p className="client-order-muted">Запись №{order.appointmentId}</p>
                    </div>
                    <span className="client-order-status" data-status={order.status}>
                      {orderStatusLabels[order.status]}
                    </span>
                  </div>

                  <div className="client-order-info">
                    <p>
                      <strong>Автомобиль:</strong> {order.vehicleName}
                    </p>
                    <p>
                      <strong>Госномер:</strong> {order.licensePlate}
                    </p>
                    <p>
                      <strong>Услуга:</strong> {order.serviceName}
                    </p>
                    <p>
                      <strong>Дата записи:</strong>{' '}
                      {new Date(order.appointmentAt).toLocaleDateString('ru-RU', moscow)}
                    </p>
                    <p>
                      <strong>Время записи:</strong>{' '}
                      {new Date(order.appointmentAt).toLocaleTimeString('ru-RU', {
                        ...moscow,
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      (Москва)
                    </p>
                    <p>
                      <strong>Дата создания заказа:</strong>{' '}
                      {new Date(order.createdAt).toLocaleString('ru-RU', moscow)}
                    </p>
                  </div>

                  <div className="client-order-status-description">
                    {order.status === 'created' && (
                      <p>Заказ создан. Обслуживание ещё не началось.</p>
                    )}
                    {order.status === 'in_progress' && (
                      <p>Ваш автомобиль находится на обслуживании.</p>
                    )}
                    {order.status === 'completed' && <p>Обслуживание автомобиля завершено.</p>}
                    {order.status === 'cancelled' && <p>Заказ был отменён.</p>}
                  </div>

                  <div className="client-order-section">
                    <h4>Работы</h4>
                    {order.works.length === 0 ? (
                      <p className="client-order-muted">Работы пока не добавлены.</p>
                    ) : (
                      <div className="client-order-items">
                        {order.works.map((work) => (
                          <div className="client-order-item" key={work.id}>
                            <div>
                              <strong>{work.name}</strong>
                              <p>{workStatusLabels[work.status]}</p>
                              <p>
                                {work.quantity} шт. × {formatPrice(work.unitPrice)}
                              </p>
                            </div>
                            <strong>{formatPrice(work.quantity * work.unitPrice)}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="client-order-section">
                    <h4>Запчасти</h4>
                    {order.parts.length === 0 ? (
                      <p className="client-order-muted">Запчасти пока не добавлены.</p>
                    ) : (
                      <div className="client-order-items">
                        {order.parts.map((part) => (
                          <div className="client-order-item" key={part.id}>
                            <div>
                              <strong>{part.name}</strong>
                              <p>
                                {part.quantity} шт. × {formatPrice(part.unitPrice)}
                              </p>
                            </div>
                            <strong>{formatPrice(part.quantity * part.unitPrice)}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="client-order-section">
                    <h4>Фотографии и документы</h4>
                    <OrderAttachmentList orderId={order.id} attachments={order.attachments} />
                  </div>

                  <OrderPricingSummary order={order} />
                  <div className="client-order-filters">
                    <Button
                      variant="secondary"
                      disabled={action.pending}
                      onClick={() => refreshOrder(order.id)}
                    >
                      Обновить заказ
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default ClientOrdersSection;
