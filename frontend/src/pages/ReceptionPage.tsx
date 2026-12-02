import { useCallback, useState } from 'react';
import { attachmentsApi } from '../api/attachments';
import type { OrderAttachment } from '../api/attachments';
import { bookingApi } from '../api/booking';
import type { AppointmentStatus } from '../api/booking';
import { ApiError } from '../api/client';
import { ordersApi } from '../api/orders';
import { staffApi } from '../api/staff';
import type { ApiOrder, OrderLineInput, OrderStatus, OrderStatusUpdate } from '../api/orders';
import ApiListStatus from '../components/ui/ApiListStatus';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import { useAuth } from '../context/AuthContext';
import { bookingStatusLabels, moscowDate } from '../features/client/bookingDetails';
import { attachmentErrorMessage } from '../features/orders/attachmentErrors';
import ReceptionOrderCard from '../features/orders/ReceptionOrderCard';
import {
  canChangeServerOrderStatus,
  matchesMechanic,
  orderStatusLabels,
  receptionErrorMessage,
} from '../features/orders/receptionOrders';
import { useApiList } from '../hooks/useApiList';
import { usePendingAction } from '../hooks/usePendingAction';

import './ReceptionPage.css';

type StatusFilter = '' | AppointmentStatus;
type OrderStatusFilter = '' | OrderStatus;
type Feedback = { section: 'appointment' | 'order'; id: number; text: string; error?: boolean };

const statusFilters: StatusFilter[] = ['', 'created', 'confirmed', 'cancelled'];
const orderStatusOptions: OrderStatusFilter[] = [
  '',
  'created',
  'in_progress',
  'completed',
  'cancelled',
];

export default function ReceptionPage() {
  const { withAuth } = useAuth();
  const loadAppointments = useCallback(
    (signal: AbortSignal) => withAuth((token) => bookingApi.listAppointments(token, signal)),
    [withAuth],
  );
  const loadOrders = useCallback(
    (signal: AbortSignal) => withAuth((token) => ordersApi.list(token, signal)),
    [withAuth],
  );
  const loadMechanics = useCallback(
    (signal: AbortSignal) => withAuth((token) => staffApi.listMechanics(token, signal)),
    [withAuth],
  );
  const appointmentList = useApiList(loadAppointments, receptionErrorMessage);
  const orderList = useApiList(loadOrders, receptionErrorMessage);
  const mechanicList = useApiList(loadMechanics, receptionErrorMessage);
  const appointments = appointmentList.items;
  const orders = orderList.items;
  const mechanics = mechanicList.items;
  const ordersByAppointment = new Map(orders.map((order) => [order.appointmentId, order]));
  const action = usePendingAction();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [appointmentDateFilter, setAppointmentDateFilter] = useState('');
  const [appointmentMechanicFilter, setAppointmentMechanicFilter] = useState('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('');
  const [orderDateFilter, setOrderDateFilter] = useState('');
  const [orderMechanicFilter, setOrderMechanicFilter] = useState('all');
  const [feedback, setFeedback] = useState<Feedback>();
  const [appointmentsWithExistingOrder, setAppointmentsWithExistingOrder] = useState<number[]>([]);

  const filteredAppointments = appointments.filter(
    (appointment) =>
      (!statusFilter || appointment.status === statusFilter) &&
      (!appointmentDateFilter || appointment.date === appointmentDateFilter) &&
      matchesMechanic(ordersByAppointment.get(appointment.id), appointmentMechanicFilter),
  );

  const normalizedOrderSearch = orderSearchQuery.trim().toLocaleLowerCase('ru-RU');
  const filteredOrders = orders.filter((order) => {
    if (orderStatusFilter && order.status !== orderStatusFilter) return false;
    if (orderDateFilter && moscowDate(new Date(order.appointmentAt)) !== orderDateFilter)
      return false;
    if (!matchesMechanic(order, orderMechanicFilter)) return false;
    if (!normalizedOrderSearch) return true;

    return [
      `Заказ №${order.id}`,
      order.clientName,
      order.clientEmail,
      order.clientPhone,
      order.vehicleName,
      order.licensePlate,
    ].some((value) => value.toLocaleLowerCase('ru-RU').includes(normalizedOrderSearch));
  });

  const createdCount = appointments.filter(
    (appointment) => appointment.status === 'created',
  ).length;
  const confirmedCount = appointments.filter(
    (appointment) => appointment.status === 'confirmed',
  ).length;
  const ordersUnavailable = orderList.loading || Boolean(orderList.error);
  const appointmentsUnavailable = appointmentList.loading || Boolean(appointmentList.error);
  const mechanicsUnavailable = mechanicList.loading || Boolean(mechanicList.error);

  function storeOrder(order: ApiOrder) {
    orderList.setItems((items) => {
      if (items.some((item) => item.id === order.id)) {
        return items.map((item) => (item.id === order.id ? order : item));
      }
      return [order, ...items].slice(0, 100);
    });
  }

  async function runAction(
    section: Feedback['section'],
    id: number,
    request: () => Promise<string>,
    recover?: (error: unknown) => Promise<string | void> | string | void,
  ) {
    let succeeded = false;
    await action.run(async () => {
      setFeedback(undefined);
      try {
        const text = await request();
        setFeedback({ section, id, text });
        succeeded = true;
      } catch (error) {
        const text = await recover?.(error);
        setFeedback({ section, id, text: text || receptionErrorMessage(error), error: true });
      }
    });
    return succeeded;
  }

  function handleConfirmAppointment(id: number) {
    return runAction(
      'appointment',
      id,
      async () => {
        const confirmed = await withAuth((token) => bookingApi.confirmAppointment(token, id));
        appointmentList.setItems((items) =>
          items.map((item) => (item.id === confirmed.id ? confirmed : item)),
        );
        return 'Запись подтверждена.';
      },
      (error) => {
        if (error instanceof ApiError && (error.status === 409 || error.status === 404))
          appointmentList.retry();
      },
    );
  }

  function handleCreateOrder(appointmentId: number) {
    return runAction(
      'appointment',
      appointmentId,
      async () => {
        const order = await withAuth((token) => ordersApi.create(token, appointmentId));
        storeOrder(order);
        return `Создан заказ №${order.id}.`;
      },
      (error) => {
        if (!(error instanceof ApiError)) return;
        if (error.status === 409 || error.status === 404) {
          appointmentList.retry();
          orderList.retry();
        }
        if (error.status === 409 && error.code === 'conflict') {
          setAppointmentsWithExistingOrder((ids) => [...ids, appointmentId]);
          return 'Для этой записи уже существует заказ.';
        }
      },
    );
  }

  async function recoverOrder(id: number, error: unknown) {
    if (!(error instanceof ApiError)) return;
    if (error.code === 'invalid_mechanic') mechanicList.retry();
    if (error.status === 404) {
      orderList.retry();
    } else if (error.status === 409) {
      try {
        storeOrder(await withAuth((token) => ordersApi.get(token, id)));
      } catch {
        orderList.retry();
      }
    }
  }

  function updateOrder(id: number, request: (token: string) => Promise<ApiOrder>, notice: string) {
    return runAction(
      'order',
      id,
      async () => {
        storeOrder(await withAuth(request));
        return notice;
      },
      (error) => recoverOrder(id, error),
    );
  }

  function handleChangeOrderStatus(order: ApiOrder, status: OrderStatusUpdate) {
    if (!canChangeServerOrderStatus(order, status)) return;
    if (status === 'cancelled' && !window.confirm(`Отменить заказ №${order.id}?`)) return;
    return updateOrder(
      order.id,
      (token) => ordersApi.updateStatus(token, order.id, status),
      `Статус заказа изменён на «${orderStatusLabels[status]}».`,
    );
  }

  function handleAddLine(id: number, kind: 'work' | 'part', input: OrderLineInput) {
    const addLine = kind === 'work' ? ordersApi.addWork : ordersApi.addPart;
    return updateOrder(
      id,
      (token) => addLine(token, id, input),
      kind === 'work' ? 'Работа добавлена.' : 'Запчасть добавлена.',
    );
  }

  function changeAttachments(id: number, update: (items: OrderAttachment[]) => OrderAttachment[]) {
    orderList.setItems((orders) =>
      orders.map((order) =>
        order.id === id ? { ...order, attachments: update(order.attachments) } : order,
      ),
    );
  }

  function handleUpload(id: number, files: File[]) {
    let count = 0;
    return runAction(
      'order',
      id,
      async () => {
        for (const file of files) {
          const attachment = await withAuth((token) => attachmentsApi.upload(token, id, file));
          changeAttachments(id, (items) => [...items, attachment]);
          count++;
        }
        try {
          storeOrder(await withAuth((token) => ordersApi.get(token, id)));
        } catch {
          return `Загружено файлов: ${count}. Обновите заказ, чтобы получить его актуальное состояние.`;
        }
        return `Загружено файлов: ${count}.`;
      },
      async (error) => {
        await recoverOrder(id, error);
        const prefix = count ? `Загружено файлов: ${count} из ${files.length}. ` : '';
        return `${prefix}«${files[count]?.name}»: ${attachmentErrorMessage(error)}`;
      },
    );
  }

  function handleDeleteFile(id: number, attachment: OrderAttachment) {
    if (!window.confirm(`Удалить файл «${attachment.name}» из заказа №${id}?`)) return;
    return runAction(
      'order',
      id,
      async () => {
        await withAuth((token) => attachmentsApi.remove(token, id, attachment.id));
        changeAttachments(id, (items) => items.filter((item) => item.id !== attachment.id));
        return `Файл «${attachment.name}» удалён.`;
      },
      async (error) => {
        await recoverOrder(id, error);
        return attachmentErrorMessage(error);
      },
    );
  }

  return (
    <div className="reception-page">
      <div className="reception-heading">
        <h1>Кабинет мастера-приёмщика</h1>
        <p>Управление клиентскими записями и заказами на обслуживание</p>
      </div>

      <div className="reception-summary">
        <Card>
          <h3>Всего записей</h3>
          <div className="reception-summary-number">
            {appointmentsUnavailable ? '—' : appointments.length}
          </div>
        </Card>

        <Card>
          <h3>Новые записи</h3>
          <div className="reception-summary-number">
            {appointmentsUnavailable ? '—' : createdCount}
          </div>
        </Card>

        <Card>
          <h3>Подтверждённые</h3>
          <div className="reception-summary-number">
            {appointmentsUnavailable ? '—' : confirmedCount}
          </div>
        </Card>

        <Card>
          <h3>Заказы</h3>
          <div className="reception-summary-number">{ordersUnavailable ? '—' : orders.length}</div>
        </Card>
      </div>

      <section className="reception-section">
        <h2>Записи клиентов</h2>
        {feedback?.section === 'appointment' &&
          !filteredAppointments.some((item) => item.id === feedback.id) && (
            <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
              {feedback.text}
            </p>
          )}
        <ApiListStatus {...appointmentList} disabled={action.pending} />
        <ApiListStatus {...mechanicList} disabled={action.pending} />
        {!mechanicsUnavailable && (
          <Button variant="secondary" disabled={action.pending} onClick={mechanicList.retry}>
            Обновить список механиков
          </Button>
        )}
        {!mechanicsUnavailable && mechanics.length === 0 && (
          <p>В списке сотрудников пока нет механиков.</p>
        )}
        {!appointmentsUnavailable && (
          <Button variant="secondary" disabled={action.pending} onClick={appointmentList.retry}>
            Обновить записи
          </Button>
        )}

        <div className="reception-filters">
          {statusFilters.map((filter) => (
            <Button
              key={filter}
              variant={statusFilter === filter ? 'primary' : 'secondary'}
              onClick={() => setStatusFilter(filter)}
            >
              {filter ? bookingStatusLabels[filter] : 'Все'}
            </Button>
          ))}
        </div>

        <div className="reception-filter-fields">
          <div className="reception-filter-field">
            <label htmlFor="appointment-date-filter">Дата записи</label>
            <input
              id="appointment-date-filter"
              type="date"
              value={appointmentDateFilter}
              onChange={(event) => setAppointmentDateFilter(event.target.value)}
            />
          </div>

          <div className="reception-filter-field">
            <label htmlFor="appointment-mechanic-filter">Исполнитель</label>
            <select
              id="appointment-mechanic-filter"
              value={appointmentMechanicFilter}
              onChange={(event) => setAppointmentMechanicFilter(event.target.value)}
            >
              <option value="all">Все исполнители</option>
              <option value="unassigned">Не назначен</option>
              {mechanics.map((mechanic) => (
                <option key={mechanic.id} value={String(mechanic.id)}>
                  {mechanic.name}
                </option>
              ))}
            </select>
          </div>

          <Button
            variant="secondary"
            onClick={() => {
              setStatusFilter('');
              setAppointmentDateFilter('');
              setAppointmentMechanicFilter('all');
            }}
          >
            Сбросить фильтры
          </Button>
        </div>

        {!appointmentsUnavailable && (
          <p className="reception-filter-summary">Найдено записей: {filteredAppointments.length}</p>
        )}

        <div className="reception-appointments">
          {appointmentsUnavailable ? null : filteredAppointments.length === 0 ? (
            <Card>
              <p>Записи с выбранными параметрами не найдены.</p>
            </Card>
          ) : (
            filteredAppointments.map((appointment) => {
              const existingOrder = ordersByAppointment.get(appointment.id);
              const hasOrder =
                existingOrder || appointmentsWithExistingOrder.includes(appointment.id);
              const canCreateOrder =
                appointment.status !== 'cancelled' && !hasOrder && !ordersUnavailable;

              return (
                <Card key={appointment.id}>
                  <div className="reception-appointment">
                    <div className="reception-appointment-heading">
                      <div>
                        <h3>Запись №{appointment.id}</h3>
                        <p>{appointment.serviceName}</p>
                      </div>
                      <span className="appointment-status">
                        {bookingStatusLabels[appointment.status]}
                      </span>
                    </div>

                    <div className="reception-appointment-info">
                      <p>
                        <strong>Клиент:</strong> {appointment.clientName}
                      </p>
                      <p>
                        <strong>Телефон:</strong> {appointment.clientPhone}
                      </p>
                      <p>
                        <strong>Автомобиль:</strong> {appointment.vehicleName}
                      </p>
                      <p>
                        <strong>Госномер:</strong> {appointment.licensePlate}
                      </p>
                      <p>
                        <strong>Дата:</strong> {appointment.date}
                      </p>
                      <p>
                        <strong>Время:</strong> {appointment.time} (Москва)
                      </p>
                    </div>

                    <div className="reception-problem">
                      <strong>Описание проблемы</strong>
                      <p>{appointment.problemDescription || 'Описание отсутствует'}</p>
                    </div>

                    <div className="reception-order-actions">
                      {appointment.status === 'created' && (
                        <Button
                          variant="secondary"
                          disabled={action.pending}
                          onClick={() => handleConfirmAppointment(appointment.id)}
                        >
                          Подтвердить запись
                        </Button>
                      )}
                      {canCreateOrder && (
                        <Button
                          disabled={action.pending}
                          onClick={() => handleCreateOrder(appointment.id)}
                        >
                          Создать заказ
                        </Button>
                      )}
                      {existingOrder && (
                        <p>
                          <strong>Заказ №{existingOrder.id} создан</strong>
                        </p>
                      )}
                      {hasOrder && !existingOrder && <p>Заказ для этой записи уже существует.</p>}
                      {appointment.status === 'cancelled' && <p>Создание заказа недоступно</p>}
                      {feedback?.section === 'appointment' && feedback.id === appointment.id && (
                        <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
                          {feedback.text}
                        </p>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      </section>

      <section className="reception-section">
        <h2>Заказы на обслуживание</h2>
        {feedback?.section === 'order' &&
          !filteredOrders.some((item) => item.id === feedback.id) && (
            <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
              {feedback.text}
            </p>
          )}
        <ApiListStatus {...orderList} disabled={action.pending} />
        {!ordersUnavailable && (
          <Button variant="secondary" disabled={action.pending} onClick={orderList.retry}>
            Обновить список заказов
          </Button>
        )}

        <div className="reception-search">
          <label htmlFor="reception-order-search">Поиск заказов</label>
          <div className="reception-search-row">
            <input
              id="reception-order-search"
              className="reception-search-input"
              type="search"
              placeholder="Номер заказа, клиент, марка или госномер"
              value={orderSearchQuery}
              onChange={(event) => setOrderSearchQuery(event.target.value)}
            />
            {orderSearchQuery && (
              <Button variant="secondary" onClick={() => setOrderSearchQuery('')}>
                Сбросить
              </Button>
            )}
          </div>

          <div className="reception-filter-fields">
            <div className="reception-filter-field">
              <label htmlFor="order-status-filter">Статус заказа</label>
              <select
                id="order-status-filter"
                value={orderStatusFilter}
                onChange={(event) => setOrderStatusFilter(event.target.value as OrderStatusFilter)}
              >
                {orderStatusOptions.map((status) => (
                  <option key={status} value={status}>
                    {status ? orderStatusLabels[status] : 'Все'}
                  </option>
                ))}
              </select>
            </div>

            <div className="reception-filter-field">
              <label htmlFor="order-date-filter">Дата записи</label>
              <input
                id="order-date-filter"
                type="date"
                value={orderDateFilter}
                onChange={(event) => setOrderDateFilter(event.target.value)}
              />
            </div>

            <div className="reception-filter-field">
              <label htmlFor="order-mechanic-filter">Исполнитель</label>
              <select
                id="order-mechanic-filter"
                value={orderMechanicFilter}
                onChange={(event) => setOrderMechanicFilter(event.target.value)}
              >
                <option value="all">Все исполнители</option>
                <option value="unassigned">Не назначен</option>
                {mechanics.map((mechanic) => (
                  <option key={mechanic.id} value={String(mechanic.id)}>
                    {mechanic.name}
                  </option>
                ))}
              </select>
            </div>

            <Button
              variant="secondary"
              onClick={() => {
                setOrderSearchQuery('');
                setOrderStatusFilter('');
                setOrderDateFilter('');
                setOrderMechanicFilter('all');
              }}
            >
              Сбросить всё
            </Button>
          </div>

          {!ordersUnavailable && (
            <p className="reception-search-result">Найдено заказов: {filteredOrders.length}</p>
          )}
        </div>

        <div className="reception-appointments">
          {ordersUnavailable ? null : orders.length === 0 ? (
            <Card>
              <p>Заказы пока не созданы.</p>
            </Card>
          ) : filteredOrders.length === 0 ? (
            <Card>
              <p>По вашему запросу или выбранным фильтрам заказы не найдены.</p>
            </Card>
          ) : (
            filteredOrders.map((order) => (
              <ReceptionOrderCard
                key={order.id}
                order={order}
                mechanics={mechanics}
                mechanicsUnavailable={mechanicsUnavailable}
                disabled={action.pending}
                feedback={
                  feedback?.section === 'order' && feedback.id === order.id ? feedback : undefined
                }
                onUpload={(files) => handleUpload(order.id, files)}
                onDelete={(attachment) => handleDeleteFile(order.id, attachment)}
                onRefresh={() =>
                  updateOrder(
                    order.id,
                    (token) => ordersApi.get(token, order.id),
                    'Заказ обновлён.',
                  )
                }
                onStatus={(status) => handleChangeOrderStatus(order, status)}
                onAddLine={(kind, line) => handleAddLine(order.id, kind, line)}
                onAssign={(workId, mechanicId) =>
                  updateOrder(
                    order.id,
                    (token) => ordersApi.assignWork(token, order.id, workId, mechanicId),
                    mechanicId === null ? 'Назначение исполнителя снято.' : 'Исполнитель назначен.',
                  )
                }
              />
            ))
          )}
        </div>
      </section>
    </div>
  );
}
