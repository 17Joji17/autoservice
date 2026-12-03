import { Badge } from '../components/ui/Workspace';
import { useCallback, useState } from 'react';
import { ApiError, apiErrorMessage } from '../api/client';
import { ordersApi } from '../api/orders';
import type { ApiOrder, ApiOrderWork, OrderStatus } from '../api/orders';
import ApiListStatus from '../components/ui/ApiListStatus';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import { useAuth } from '../context/AuthContext';
import OrderAttachmentList from '../features/orders/OrderAttachmentList';
import OrderPricingSummary from '../features/orders/OrderPricingSummary';
import { assignedWorkOrders, nextWorkStatus } from '../features/orders/mechanicOrders';
import { orderStatusLabels, workStatusLabels } from '../features/orders/receptionOrders';
import LoadMore from '../components/ui/LoadMore';
import { usePaginatedList } from '../hooks/usePaginatedList';
import { usePendingAction } from '../hooks/usePendingAction';

import './MechanicPage.css';

type OrderStatusFilter = '' | OrderStatus;
const statusFilters: OrderStatusFilter[] = ['', 'created', 'in_progress', 'completed', 'cancelled'];
const moscowTime = { timeZone: 'Europe/Moscow' };

function mechanicErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 403 || error.status === 404) return 'Заказ больше недоступен.';
    if (error.status === 409)
      return 'Не удалось изменить статус работы. Проверьте текущее состояние заказа и назначения.';
    if (error.status === 422) return 'Сервер отклонил запрошенный статус работы.';
  }
  return apiErrorMessage(error);
}

function MechanicPage() {
  const { user, withAuth } = useAuth();
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>('');
  const loadOrders = useCallback(
    (offset: number, signal: AbortSignal) =>
      withAuth((token) =>
        ordersApi.list(token, signal, offset, { status: statusFilter || undefined }),
      ),
    [withAuth, statusFilter],
  );
  const orderList = usePaginatedList(loadOrders, mechanicErrorMessage);
  const action = usePendingAction();
  const [feedback, setFeedback] = useState<{ id: number; message: string; error?: boolean }>();

  const unavailable = orderList.loading || Boolean(orderList.error);
  const assignedOrders = assignedWorkOrders(orderList.items, user?.id);
  const filteredOrders = assignedOrders;
  const totalAssignedWorks = assignedOrders.reduce(
    (sum, { assignedWorks }) => sum + assignedWorks.length,
    0,
  );
  const activeOrdersCount = assignedOrders.filter(
    ({ order }) => order.status === 'in_progress',
  ).length;
  const completedOrdersCount = assignedOrders.filter(
    ({ order }) => order.status === 'completed',
  ).length;

  function storeOrder(order: ApiOrder) {
    if (statusFilter && statusFilter !== order.status) orderList.retry();
    else orderList.replaceItem(order);
  }

  function runOrderRequest(
    id: number,
    request: (token: string) => Promise<ApiOrder>,
    message: string,
    refreshList = false,
  ) {
    return action.run(async () => {
      setFeedback(undefined);
      try {
        const updated = await withAuth(request);
        if (refreshList) orderList.retry();
        else storeOrder(updated);
        setFeedback({ id, message });
      } catch (error) {
        setFeedback({ id, message: mechanicErrorMessage(error), error: true });
        if (!(error instanceof ApiError)) return;
        if (error.status === 409) {
          try {
            storeOrder(await withAuth((token) => ordersApi.get(token, id)));
            return;
          } catch {
            // The assignment may have changed since the list was loaded.
          }
        }
        if ([403, 404, 409].includes(error.status)) orderList.retry();
      }
    });
  }

  function changeWorkStatus(order: ApiOrder, work: ApiOrderWork) {
    const next = nextWorkStatus(order.status, work, user?.id);
    if (!next) return;
    return runOrderRequest(
      order.id,
      (token) => ordersApi.updateWorkStatus(token, order.id, work.id, next),
      next === 'in_progress' ? 'Работа начата.' : 'Работа завершена.',
      true,
    );
  }

  return (
    <div className="mechanic-page">
      <div className="mechanic-heading">
        <h1>Кабинет механика</h1>
        <p>Просмотр назначенных работ и заказов на обслуживание</p>
      </div>

      <Card>
        <div className="mechanic-selector">
          <div>
            <h2>{user?.name}</h2>
            <p>Механик</p>
          </div>
        </div>
      </Card>

      <div className="mechanic-summary">
        <Card>
          <h3>Загруженные заказы</h3>
          <div className="mechanic-summary-number">{unavailable ? '—' : assignedOrders.length}</div>
          <p>Заказы с назначенными работами</p>
        </Card>
        <Card>
          <h3>Назначенные работы</h3>
          <div className="mechanic-summary-number">{unavailable ? '—' : totalAssignedWorks}</div>
          <p>В загруженных заказах</p>
        </Card>
        <Card>
          <h3>В работе</h3>
          <div className="mechanic-summary-number">{unavailable ? '—' : activeOrdersCount}</div>
          <p>Активные заказы</p>
        </Card>
        <Card>
          <h3>Завершённые</h3>
          <div className="mechanic-summary-number">{unavailable ? '—' : completedOrdersCount}</div>
          <p>Завершённые заказы</p>
        </Card>
      </div>

      <section className="mechanic-section">
        <h2>Мои заказы и работы</h2>
        <ApiListStatus {...orderList} disabled={action.pending} />
        {feedback &&
          (unavailable || !filteredOrders.some(({ order }) => order.id === feedback.id)) && (
            <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
              {feedback.message}
            </p>
          )}
        <div className="mechanic-filters">
          {statusFilters.map((filter) => (
            <Button
              key={filter}
              variant={statusFilter === filter ? 'primary' : 'secondary'}
              onClick={() => setStatusFilter(filter)}
            >
              {filter ? orderStatusLabels[filter] : 'Все'}
            </Button>
          ))}
          {!unavailable && (
            <Button variant="secondary" disabled={action.pending} onClick={orderList.retry}>
              Обновить список
            </Button>
          )}
        </div>

        <div className="mechanic-orders">
          {unavailable ? null : filteredOrders.length === 0 ? (
            <Card>
              <div className="mechanic-empty">
                <h3>Заказы не найдены</h3>
                <p>
                  {statusFilter
                    ? 'Заказы с выбранным статусом отсутствуют.'
                    : 'У вас пока нет назначенных работ.'}
                </p>
              </div>
            </Card>
          ) : (
            filteredOrders.map(({ order, assignedWorks }) => {
              const assignedWorksTotal = assignedWorks.reduce(
                (sum, work) => sum + work.quantity * work.unitPrice,
                0,
              );

              return (
                <Card key={order.id}>
                  <div className="mechanic-order">
                    <div className="mechanic-order-heading">
                      <div>
                        <h3>Заказ №{order.id}</h3>
                        <p>Запись №{order.appointmentId}</p>
                      </div>
                      <Badge status={order.status}>{orderStatusLabels[order.status]}</Badge>
                    </div>

                    <div className="mechanic-filters">
                      <Button
                        variant="secondary"
                        disabled={action.pending}
                        onClick={() =>
                          runOrderRequest(
                            order.id,
                            (token) => ordersApi.get(token, order.id),
                            'Заказ обновлён.',
                          )
                        }
                      >
                        Обновить заказ
                      </Button>
                    </div>
                    {feedback?.id === order.id && (
                      <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
                        {feedback.message}
                      </p>
                    )}
                    <div className="mechanic-order-info">
                      <p>
                        <strong>Клиент:</strong> {order.clientName}
                      </p>
                      <p>
                        <strong>Телефон:</strong> {order.clientPhone}
                      </p>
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
                        {new Date(order.appointmentAt).toLocaleDateString('ru-RU', moscowTime)}
                      </p>
                      <p>
                        <strong>Время записи:</strong>{' '}
                        {new Date(order.appointmentAt).toLocaleTimeString('ru-RU', {
                          ...moscowTime,
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        (Москва)
                      </p>
                      <p>
                        <strong>Дата создания заказа:</strong>{' '}
                        {new Date(order.createdAt).toLocaleString('ru-RU', moscowTime)}
                      </p>
                    </div>

                    <div className="mechanic-problem">
                      <h4>Описание проблемы</h4>
                      <p>{order.problemDescription || 'Описание отсутствует'}</p>
                    </div>

                    <div className="mechanic-work-section">
                      <h4>Назначенные мне работы</h4>
                      <div className="mechanic-work-list">
                        {assignedWorks.map((work) => {
                          const next = nextWorkStatus(order.status, work, user?.id);
                          return (
                            <div className="mechanic-work-item" key={work.id}>
                              <div>
                                <strong>{work.name}</strong>
                                <p>
                                  <Badge status={work.status}>
                                    {workStatusLabels[work.status]}
                                  </Badge>
                                </p>
                                <p>Количество: {work.quantity}</p>
                                <p>Цена за единицу: {work.unitPrice.toLocaleString('ru-RU')} ₽</p>
                              </div>
                              <div className="mechanic-work-actions">
                                <strong>
                                  {(work.quantity * work.unitPrice).toLocaleString('ru-RU')} ₽
                                </strong>
                                {next && (
                                  <Button
                                    disabled={action.pending}
                                    onClick={() => changeWorkStatus(order, work)}
                                  >
                                    {next === 'in_progress' ? 'Начать работу' : 'Завершить работу'}
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <div className="mechanic-work-total">
                        <strong>Стоимость назначенных работ:</strong>
                        <strong>{assignedWorksTotal.toLocaleString('ru-RU')} ₽</strong>
                      </div>
                    </div>

                    <div className="mechanic-work-section">
                      <h4>Фотографии и документы</h4>
                      <OrderAttachmentList orderId={order.id} attachments={order.attachments} />
                    </div>

                    <details className="order-disclosure">
                      <summary>Стоимость заказа</summary>
                      <OrderPricingSummary order={order} />
                    </details>

                    <div className="mechanic-status-info">
                      {order.status === 'created' && (
                        <p>Заказ создан. Ожидается начало обслуживания.</p>
                      )}
                      {order.status === 'in_progress' && <p>Заказ находится в работе.</p>}
                      {order.status === 'completed' && <p>Обслуживание завершено.</p>}
                      {order.status === 'cancelled' && <p>Заказ отменён.</p>}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
        <LoadMore {...orderList} disabled={action.pending} />
      </section>
    </div>
  );
}

export default MechanicPage;
