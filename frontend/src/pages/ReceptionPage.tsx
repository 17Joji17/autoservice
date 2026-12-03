import { useSearchParams } from 'react-router';
import Modal from '../components/ui/Modal';
import { Badge, EmptyState, SectionTabs, Table, TableCell } from '../components/ui/Workspace';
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
import LoadMore from '../components/ui/LoadMore';
import { usePaginatedList } from '../hooks/usePaginatedList';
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

const receptionTabs = [
  ['appointments', 'Записи клиентов'],
  ['orders', 'Заказы'],
] as const;

export default function ReceptionPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get('section') === 'orders' ? 'orders' : 'appointments';
  const [selectedOrder, setSelectedOrder] = useState<ApiOrder>();
  const [appointmentQuery, setAppointmentQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('');
  const [appointmentDateFilter, setAppointmentDateFilter] = useState('');
  const [appointmentMechanicFilter, setAppointmentMechanicFilter] = useState('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatusFilter>('');
  const [orderDateFilter, setOrderDateFilter] = useState('');
  const [orderMechanicFilter, setOrderMechanicFilter] = useState('all');
  const [feedback, setFeedback] = useState<Feedback>();
  const [appointmentsWithExistingOrder, setAppointmentsWithExistingOrder] = useState<number[]>([]);

  const { withAuth } = useAuth();
  const appointmentSearch = appointmentQuery.trim().toLocaleLowerCase('ru-RU');
  const orderSearch = orderSearchQuery.trim().replace(/^заказ\s*№\s*(?=\d)/iu, '');
  const loadAppointments = useCallback(
    (offset: number, signal: AbortSignal) =>
      withAuth((token) =>
        bookingApi.listAppointments(token, signal, offset, {
          status: statusFilter || undefined,
          date: appointmentDateFilter,
        }),
      ),
    [withAuth, statusFilter, appointmentDateFilter],
  );
  const loadOrders = useCallback(
    (offset: number, signal: AbortSignal) =>
      withAuth((token) =>
        ordersApi.list(token, signal, offset, {
          status: orderStatusFilter || undefined,
          date: orderDateFilter,
          q: orderSearch,
          mechanicId: /^\d+$/.test(orderMechanicFilter) ? orderMechanicFilter : undefined,
        }),
      ),
    [withAuth, orderStatusFilter, orderDateFilter, orderSearch, orderMechanicFilter],
  );
  const loadRelatedOrders = useCallback(
    (offset: number, signal: AbortSignal) =>
      withAuth((token) => ordersApi.list(token, signal, offset)),
    [withAuth],
  );
  const loadMechanics = useCallback(
    (signal: AbortSignal) => withAuth((token) => staffApi.listMechanics(token, signal)),
    [withAuth],
  );
  const appointmentList = usePaginatedList(
    loadAppointments,
    receptionErrorMessage,
    JSON.stringify([appointmentSearch, appointmentMechanicFilter]),
  );
  const orderList = usePaginatedList(loadOrders, receptionErrorMessage);
  const relatedOrders = usePaginatedList(loadRelatedOrders, receptionErrorMessage);
  const mechanicList = useApiList(loadMechanics, receptionErrorMessage);
  const appointments = appointmentList.items;
  const orders = orderList.items;
  const mechanics = mechanicList.items;
  const ordersByAppointment = new Map(
    [...relatedOrders.items, ...orders].map((order) => [order.appointmentId, order]),
  );
  const action = usePendingAction();

  const relatedOrdersIncomplete =
    relatedOrders.loading || Boolean(relatedOrders.error) || relatedOrders.hasMore;
  const filteredAppointments = appointments.filter(
    (appointment) =>
      (!statusFilter || appointment.status === statusFilter) &&
      [
        appointment.clientName,
        appointment.clientPhone,
        appointment.vehicleName,
        appointment.licensePlate,
      ].some((value) => value.toLocaleLowerCase('ru-RU').includes(appointmentSearch)) &&
      (!appointmentDateFilter || appointment.date === appointmentDateFilter) &&
      (appointmentMechanicFilter !== 'unassigned' ||
        ordersByAppointment.has(appointment.id) ||
        !relatedOrdersIncomplete) &&
      matchesMechanic(ordersByAppointment.get(appointment.id), appointmentMechanicFilter),
  );

  const filteredOrders = orders.filter((order) => matchesMechanic(order, orderMechanicFilter));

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
    setSelectedOrder((previous) => (previous?.id === order.id ? order : previous));
    orderList.replaceItem(order);
    relatedOrders.replaceItem(order);
  }

  function reloadOrders() {
    orderList.retry();
    relatedOrders.retry();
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
        await withAuth((token) => bookingApi.confirmAppointment(token, id));
        appointmentList.retry();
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
        setAppointmentsWithExistingOrder((ids) => [...ids, appointmentId]);
        reloadOrders();
        return `Создан заказ №${order.id}.`;
      },
      (error) => {
        if (!(error instanceof ApiError)) return;
        if (error.status === 409 || error.status === 404) {
          appointmentList.retry();
          reloadOrders();
        }
        if (error.status === 409 && error.code === 'conflict') {
          setAppointmentsWithExistingOrder((ids) =>
            ids.includes(appointmentId) ? ids : [...ids, appointmentId],
          );
          return 'Для этой записи уже существует заказ.';
        }
      },
    );
  }

  async function recoverOrder(id: number, error: unknown) {
    if (!(error instanceof ApiError)) return;
    if (error.code === 'invalid_mechanic') mechanicList.retry();
    if (error.status === 404) {
      setSelectedOrder((previous) => (previous?.id === id ? undefined : previous));
      reloadOrders();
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
        reloadOrders();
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
    setSelectedOrder((previous) =>
      previous?.id === id ? { ...previous, attachments: update(previous.attachments) } : previous,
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
        reloadOrders();
        try {
          storeOrder(await withAuth((token) => ordersApi.get(token, id)));
        } catch {
          return `Загружено файлов: ${count}. Обновите заказ, чтобы получить его актуальное состояние.`;
        }
        return `Загружено файлов: ${count}.`;
      },
      async (error) => {
        await recoverOrder(id, error);
        if (count) reloadOrders();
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
        reloadOrders();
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
        <h1>{view === 'orders' ? 'Заказы на обслуживание' : 'Записи клиентов'}</h1>
        <p>Управление клиентскими записями и заказами на обслуживание</p>
      </div>

      <SectionTabs label="Приёмка" path="/master" active={view} items={receptionTabs} />
      <div className="reception-summary">
        <Card>
          <h3>Загруженные записи</h3>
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
          <h3>Готовы к приёму</h3>
          <div className="reception-summary-number">
            {appointmentsUnavailable ? '—' : confirmedCount}
          </div>
        </Card>

        <Card>
          <h3>Загруженные заказы</h3>
          <div className="reception-summary-number">{ordersUnavailable ? '—' : orders.length}</div>
        </Card>
      </div>

      <section className="reception-section" hidden={view !== 'appointments'}>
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
            <label htmlFor="appointment-query">Клиент или автомобиль</label>
            <input
              id="appointment-query"
              type="search"
              value={appointmentQuery}
              placeholder="Имя, телефон, марка или госномер"
              onChange={(event) => setAppointmentQuery(event.target.value)}
            />
          </div>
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
              setAppointmentQuery('');
              setAppointmentDateFilter('');
              setAppointmentMechanicFilter('all');
            }}
          >
            Сбросить фильтры
          </Button>
        </div>

        {!appointmentsUnavailable && (
          <p className="reception-filter-summary">
            Показано записей: {filteredAppointments.length}
          </p>
        )}

        {(appointmentSearch || appointmentMechanicFilter !== 'all') && (
          <p>Поиск по тексту и механикам учитывает загруженные записи и связанные заказы.</p>
        )}
        <ApiListStatus {...relatedOrders} disabled={action.pending} />
        <LoadMore
          {...relatedOrders}
          disabled={action.pending}
          label="Загрузить ещё связанные заказы"
        />
        <div className="reception-appointments">
          {appointmentsUnavailable ? null : filteredAppointments.length === 0 ? (
            <Card>
              <p>
                {appointmentList.hasMore ||
                (appointmentMechanicFilter !== 'all' && relatedOrdersIncomplete)
                  ? 'Среди загруженных данных совпадений пока нет.'
                  : 'Записи с выбранными параметрами не найдены.'}
              </p>
            </Card>
          ) : (
            filteredAppointments.map((appointment) => {
              const existingOrder = ordersByAppointment.get(appointment.id);
              const hasOrder =
                existingOrder || appointmentsWithExistingOrder.includes(appointment.id);
              const canCreateOrder =
                appointment.status !== 'cancelled' &&
                !hasOrder &&
                !relatedOrders.loading &&
                !relatedOrders.error;

              return (
                <Card key={appointment.id}>
                  <div className="reception-appointment">
                    <div className="reception-appointment-heading reception-booking-heading">
                      <div>
                        <h3>Запись №{appointment.id}</h3>
                        <p>{appointment.serviceName}</p>
                      </div>
                      <Badge status={appointment.status}>
                        {bookingStatusLabels[appointment.status]}
                      </Badge>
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
                          <Button
                            variant="outline"
                            onClick={() => {
                              setSelectedOrder(existingOrder);
                              setParams({ section: 'orders' });
                            }}
                          >
                            Открыть заказ №{existingOrder.id}
                          </Button>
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
        <LoadMore {...appointmentList} disabled={action.pending} />
      </section>
      <section className="reception-section" hidden={view !== 'orders'}>
        <h2>Заказы на обслуживание</h2>
        {feedback?.section === 'order' &&
          !filteredOrders.some((item) => item.id === feedback.id) && (
            <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
              {feedback.text}
            </p>
          )}
        <ApiListStatus {...orderList} disabled={action.pending} />
        {!ordersUnavailable && (
          <Button variant="secondary" disabled={action.pending} onClick={reloadOrders}>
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
            <p className="reception-search-result">
              Показано заказов: {filteredOrders.length}
              {orderMechanicFilter === 'unassigned' &&
                orderList.hasMore &&
                ' · поиск по загруженным заказам'}
            </p>
          )}
        </div>

        <div className="reception-appointments">
          {ordersUnavailable ? null : orders.length === 0 ? (
            <EmptyState>Заказы пока не созданы.</EmptyState>
          ) : filteredOrders.length === 0 ? (
            <EmptyState>По выбранным фильтрам заказы не найдены.</EmptyState>
          ) : (
            <Table
              label="Заказы на обслуживание"
              headers={['Заказ', 'Клиент и автомобиль', 'Дата записи', 'Статус', 'Действие']}
            >
              {filteredOrders.map((order) => (
                <tr role="row" key={order.id}>
                  <TableCell label="Заказ">
                    <strong>№{order.id}</strong>
                    <small>Запись №{order.appointmentId}</small>
                  </TableCell>
                  <TableCell label="Клиент и автомобиль">
                    {order.clientName}
                    <small>
                      {order.vehicleName} · {order.licensePlate}
                    </small>
                  </TableCell>
                  <TableCell label="Дата записи">
                    {moscowDate(new Date(order.appointmentAt))}
                  </TableCell>
                  <TableCell label="Статус">
                    <Badge status={order.status}>{orderStatusLabels[order.status]}</Badge>
                  </TableCell>
                  <TableCell label="Действие">
                    <Button variant="outline" onClick={() => setSelectedOrder(order)}>
                      Открыть
                    </Button>
                  </TableCell>
                </tr>
              ))}
            </Table>
          )}
        </div>
        <LoadMore {...orderList} disabled={action.pending} />
      </section>
      {view === 'orders' && selectedOrder && (
        <Modal title={'Заказ на обслуживание'} onClose={() => setSelectedOrder(undefined)}>
          <ReceptionOrderCard
            key={selectedOrder.id}
            order={selectedOrder}
            mechanics={mechanics}
            mechanicsUnavailable={mechanicsUnavailable}
            disabled={action.pending}
            feedback={
              feedback?.section === 'order' && feedback.id === selectedOrder.id
                ? feedback
                : undefined
            }
            onUpload={(files) => handleUpload(selectedOrder.id, files)}
            onDelete={(attachment) => handleDeleteFile(selectedOrder.id, attachment)}
            onRefresh={() =>
              updateOrder(
                selectedOrder.id,
                (token) => ordersApi.get(token, selectedOrder.id),
                'Заказ обновлён.',
              )
            }
            onStatus={(status) => handleChangeOrderStatus(selectedOrder, status)}
            onAddLine={(kind, line) => handleAddLine(selectedOrder.id, kind, line)}
            onAssign={(workId, mechanicId) =>
              updateOrder(
                selectedOrder.id,
                (token) => ordersApi.assignWork(token, selectedOrder.id, workId, mechanicId),
                mechanicId === null ? 'Назначение исполнителя снято.' : 'Исполнитель назначен.',
              )
            }
          />
        </Modal>
      )}
    </div>
  );
}
