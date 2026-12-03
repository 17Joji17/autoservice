import VehiclePhoto from '../features/client/VehiclePhoto';
import VehiclePhotoEditor from '../features/client/VehiclePhotoEditor';
import { createVehiclePhotoCache } from '../features/client/vehiclePhotoData';
import { groupServices } from '../features/client/serviceGroups';
import { Link, useSearchParams } from 'react-router';
import { Badge, SectionTabs } from '../components/ui/Workspace';
import Icon from '../components/ui/Icon';
import { ordersApi } from '../api/orders';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { bookingApi } from '../api/booking';
import type { BookingInput, BookingSlot, VehicleInput } from '../api/booking';
import { ApiError } from '../api/client';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import { useAuth } from '../context/AuthContext';
import ProfileSection from '../features/auth/ProfileSection';
import AddVehicleForm from '../features/client/AddVehicleForm';
import AppointmentForm from '../features/client/AppointmentForm';
import ApiListStatus from '../components/ui/ApiListStatus';
import RescheduleAppointmentForm from '../features/client/RescheduleAppointmentForm';
import {
  assertAvailableSlot,
  bookingErrorMessage,
  bookingStatusLabels,
  rescheduleWithAvailabilityCheck,
} from '../features/client/bookingDetails';
import { useApiList } from '../hooks/useApiList';
import LoadMore from '../components/ui/LoadMore';
import { usePaginatedList } from '../hooks/usePaginatedList';
import { usePendingAction } from '../hooks/usePendingAction';
import ClientOrdersSection from '../features/orders/ClientOrdersSection';

import './ClientPage.css';

async function confirmAvailability(slot: BookingSlot, serviceId: number) {
  const { slots } = await bookingApi.getAvailability(slot.date, serviceId);
  assertAvailableSlot(slot, slots);
}

const clientTabs = [
  ['overview', 'Обзор'],
  ['vehicles', 'Автомобили'],
  ['appointments', 'Записи'],
  ['orders', 'Заказы'],
  ['history', 'История'],
  ['profile', 'Профиль'],
] as const;

function ClientOrderCount() {
  const { withAuth } = useAuth();
  const load = useCallback(
    (offset: number, signal: AbortSignal) =>
      withAuth((token) => ordersApi.list(token, signal, offset)),
    [withAuth],
  );
  const orders = usePaginatedList(load);
  return (
    <Card>
      <h3>Мои заказы</h3>
      <div className="summary-number">
        {orders.loading || orders.error ? '—' : orders.items.length + (orders.hasMore ? '+' : '')}
      </div>
      <Link className="profile-link" to="/client?section=orders">
        Открыть заказы
      </Link>
    </Card>
  );
}

function ClientPage() {
  const [params, setParams] = useSearchParams();
  const activeSection = clientTabs.find(([id]) => id === params.get('section'))?.[0] ?? 'overview';
  const { user, withAuth } = useAuth();
  const loadVehicles = useCallback(
    (signal: AbortSignal) => withAuth((token) => bookingApi.listVehicles(token, signal)),
    [withAuth],
  );
  const loadAppointments = useCallback(
    (offset: number, signal: AbortSignal) =>
      withAuth((token) => bookingApi.listAppointments(token, signal, offset)),
    [withAuth],
  );

  const vehicleList = useApiList(loadVehicles, bookingErrorMessage);
  const serviceList = useApiList(bookingApi.listServices, bookingErrorMessage);
  const appointmentList = usePaginatedList(loadAppointments, bookingErrorMessage);
  const vehicles = vehicleList.items;
  const photoCache = useMemo(
    () =>
      createVehiclePhotoCache((id) => withAuth((token) => bookingApi.getVehiclePhoto(token, id))),
    [withAuth],
  );
  useEffect(() => photoCache.retain(vehicles), [photoCache, vehicles]);
  const availableServices = serviceList.items.filter((service) => service.isAvailable);
  const appointments = appointmentList.items;
  const vehicleAction = usePendingAction();
  const appointmentAction = usePendingAction();

  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<number | null>(null);
  const [isAppointmentFormOpen, setIsAppointmentFormOpen] = useState(
    () => params.get('new') === '1',
  );
  const [reschedulingAppointmentId, setReschedulingAppointmentId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [appointmentNotice, setAppointmentNotice] = useState('');
  const [appointmentError, setAppointmentError] = useState('');
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const canCreateAppointment =
    !vehicleList.loading &&
    !vehicleList.error &&
    !serviceList.loading &&
    !serviceList.error &&
    !appointmentList.loading &&
    !appointmentList.error &&
    vehicles.length > 0 &&
    availableServices.length > 0;
  const editingVehicle = vehicles.find((vehicle) => vehicle.id === editingVehicleId);
  const reschedulingAppointment = appointments.find(
    (appointment) =>
      appointment.id === reschedulingAppointmentId &&
      appointment.status !== 'cancelled' &&
      Date.parse(appointment.startsAt) > now,
  );

  function handleCancelForm() {
    setIsAddFormOpen(false);
    setEditingVehicleId(null);
  }

  function handleSaveVehicle(vehicle: VehicleInput) {
    return vehicleAction.run(async () => {
      const id = editingVehicleId;
      const saved = await withAuth((token) =>
        id === null
          ? bookingApi.createVehicle(token, vehicle)
          : bookingApi.updateVehicle(token, id, vehicle),
      );
      vehicleList.setItems((items) =>
        id === null
          ? [...items, saved]
          : items.map((item) => (item.id === saved.id ? saved : item)),
      );
      setNotice(
        id === null
          ? 'Автомобиль успешно добавлен в список'
          : 'Данные автомобиля успешно обновлены',
      );
      handleCancelForm();
    });
  }

  function saveVehiclePhoto(id: number, file: File | null) {
    return vehicleAction.run(async () => {
      const saved = await withAuth((token) =>
        file
          ? bookingApi.uploadVehiclePhoto(token, id, file)
          : bookingApi.deleteVehiclePhoto(token, id),
      );
      vehicleList.setItems((items) => items.map((item) => (item.id === saved.id ? saved : item)));
      setNotice(file ? 'Фотография сохранена.' : 'Фотография удалена.');
    });
  }

  function handleSaveAppointment(data: BookingInput) {
    return appointmentAction.run(async () => {
      await confirmAvailability(data, data.serviceId);
      await withAuth((token) => bookingApi.createAppointment(token, data));
      appointmentList.retry();
      setIsAppointmentFormOpen(false);
      setAppointmentNotice('Запись успешно создана');
    });
  }

  function handleRescheduleAppointment(slot: BookingSlot) {
    const appointment = reschedulingAppointment;
    if (!appointment) return Promise.resolve();

    return appointmentAction.run(async () => {
      try {
        await rescheduleWithAvailabilityCheck(withAuth, appointment.id, slot);
        appointmentList.retry();
        setReschedulingAppointmentId(null);
        setAppointmentNotice('Запись успешно перенесена');
      } catch (error) {
        if (error instanceof ApiError && error.code === 'not_reschedulable') {
          setAppointmentError(bookingErrorMessage(error));
          appointmentList.retry();
        }
        throw error;
      }
    });
  }

  async function handleCancelBooking(appointmentId: number) {
    if (!window.confirm('Отменить запись? Связанный заказ в статусе «Создан» тоже будет отменён.'))
      return;
    await appointmentAction.run(async () => {
      setAppointmentNotice('');
      setAppointmentError('');
      try {
        await withAuth((token) => bookingApi.cancelAppointment(token, appointmentId));
        appointmentList.retry();
        if (reschedulingAppointmentId === appointmentId) setReschedulingAppointmentId(null);
        setAppointmentNotice('Запись отменена');
      } catch (error) {
        setAppointmentError(bookingErrorMessage(error));
        if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
          appointmentList.retry();
        }
      }
    });
  }

  const nearest = appointments
    .filter((item) => item.status !== 'cancelled' && Date.parse(item.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];

  return (
    <div className="client-page">
      <div className="client-heading">
        <div>
          <h1>Личный кабинет</h1>
          <p>Добро пожаловать, {user?.name}!</p>
        </div>
      </div>

      <SectionTabs
        label="Разделы личного кабинета"
        path="/client"
        active={activeSection}
        items={clientTabs}
      />
      <div className="overview-banner" hidden={activeSection !== 'overview'}>
        <Card className="overview-next">
          <div className="overview-next-title">
            <Icon name="calendar" />
            <h2>
              {appointmentList.hasMore ? 'Ближайшая из загруженных записей' : 'Ближайшая запись'}
            </h2>
          </div>
          {nearest ? (
            <>
              <Badge status={nearest.status}>{bookingStatusLabels[nearest.status]}</Badge>
              <h3>{nearest.serviceName}</h3>
              <p>
                {nearest.date} · {nearest.time} (Москва) · пост №{nearest.bayId}
              </p>
            </>
          ) : (
            <p>
              {appointmentList.loading
                ? 'Загружаем записи…'
                : appointmentList.error ||
                  (appointmentList.hasMore
                    ? 'Среди загруженных записей предстоящих нет.'
                    : 'Предстоящих записей пока нет.')}
            </p>
          )}
          <div className="hero-actions">
            <Button
              onClick={() => {
                setReschedulingAppointmentId(null);
                setIsAppointmentFormOpen(true);
                setParams({ section: 'appointments' });
              }}
            >
              <Icon name="calendar" />
              Записаться на обслуживание
            </Button>
            {!vehicles.length && !vehicleList.loading && !vehicleList.error && (
              <Link className="ui-button ui-button--outline" to="/client?section=vehicles">
                Добавить автомобиль
              </Link>
            )}
          </div>
        </Card>
      </div>
      <div className="client-summary" hidden={activeSection !== 'overview'}>
        <Card>
          <h3>Мои автомобили</h3>

          <div className="summary-number">
            {vehicleList.loading || vehicleList.error ? '—' : vehicles.length}
          </div>

          <p>Добавлено автомобилей</p>
        </Card>

        <Card>
          <h3>Мои записи</h3>

          <div className="summary-number">
            {appointmentList.loading || appointmentList.error
              ? '—'
              : appointments.length + (appointmentList.hasMore ? '+' : '')}
          </div>

          <p>Записей на обслуживание</p>
        </Card>
        {activeSection === 'overview' && <ClientOrderCount />}
      </div>

      <div hidden={activeSection !== 'profile'}>
        <ProfileSection showAvatar />
      </div>

      <section className="client-section" hidden={activeSection !== 'vehicles'}>
        <div className="client-section-title">
          <h2>Мои автомобили</h2>

          <Button
            disabled={vehicleAction.pending || vehicleList.loading || Boolean(vehicleList.error)}
            onClick={() => {
              setIsAddFormOpen((value) => !value);
              setEditingVehicleId(null);
              setNotice('');
            }}
          >
            {isAddFormOpen ? 'Закрыть форму' : '+ Добавить автомобиль'}
          </Button>
        </div>

        {(isAddFormOpen || editingVehicle) && (
          <div className="vehicle-add-form">
            <AddVehicleForm
              key={editingVehicleId ?? 'new'}
              pending={vehicleAction.pending}
              initialData={editingVehicle}
              photoEditor={
                editingVehicle && (
                  <VehiclePhotoEditor
                    hasPhoto={Boolean(editingVehicle.photoVersion)}
                    pending={vehicleAction.pending || vehicleList.loading}
                    onSave={(file) => saveVehiclePhoto(editingVehicle.id, file)}
                  />
                )
              }
              onSave={handleSaveVehicle}
              onCancel={handleCancelForm}
            />
          </div>
        )}

        {notice && (
          <p className="form-message" role="status">
            {notice}
          </p>
        )}

        <ApiListStatus {...vehicleList} />
        {!vehicleList.loading && !vehicleList.error && vehicles.length === 0 && (
          <p>У вас пока нет автомобилей.</p>
        )}

        <div className="client-grid">
          {activeSection === 'vehicles' &&
            vehicles.map((vehicle) => (
              <Card key={vehicle.id}>
                <div className="vehicle-card">
                  <div className="vehicle-card-details">
                    <h3 className="vehicle-card-name">
                      {vehicle.brand} {vehicle.model}
                    </h3>
                    <p className="vehicle-card-info">Год выпуска: {vehicle.year}</p>
                    <p className="vehicle-card-info">Госномер: {vehicle.licensePlate}</p>
                    <div className="vehicle-card-actions">
                      <Button
                        variant="secondary"
                        disabled={
                          vehicleAction.pending || vehicleList.loading || Boolean(vehicleList.error)
                        }
                        onClick={() => {
                          setEditingVehicleId(vehicle.id);
                          setIsAddFormOpen(false);
                          setNotice('');
                        }}
                      >
                        Редактировать
                      </Button>
                    </div>
                  </div>
                  <VehiclePhoto vehicle={vehicle} cache={photoCache} />
                </div>
              </Card>
            ))}
        </div>
      </section>

      <section className="client-section" hidden={activeSection !== 'appointments'}>
        <div className="client-section-title">
          <h2>Записи на обслуживание</h2>

          {canCreateAppointment && (
            <Button
              disabled={appointmentAction.pending}
              onClick={() => {
                setIsAppointmentFormOpen((value) => !value);
                setReschedulingAppointmentId(null);
                setAppointmentNotice('');
                setAppointmentError('');
              }}
            >
              {isAppointmentFormOpen ? 'Закрыть форму' : '+ Записаться'}
            </Button>
          )}
        </div>

        <ApiListStatus {...appointmentList} />
        {!appointmentList.loading && !appointmentList.error && appointments.length === 0 && (
          <p>У вас пока нет записей на обслуживание.</p>
        )}
        {!vehicleList.loading && !vehicleList.error && vehicles.length === 0 && (
          <p>Чтобы создать запись, сначала добавьте автомобиль.</p>
        )}

        {isAppointmentFormOpen && canCreateAppointment && (
          <div className="vehicle-add-form">
            <AppointmentForm
              vehicles={vehicles}
              photoCache={photoCache}
              services={availableServices}
              pending={appointmentAction.pending}
              onSave={handleSaveAppointment}
              onCancel={() => setIsAppointmentFormOpen(false)}
            />
          </div>
        )}

        {reschedulingAppointment && (
          <div className="vehicle-add-form">
            <RescheduleAppointmentForm
              key={reschedulingAppointment.id}
              appointment={reschedulingAppointment}
              pending={
                appointmentAction.pending ||
                appointmentList.loading ||
                Boolean(appointmentList.error)
              }
              onSave={handleRescheduleAppointment}
              onCancel={() => {
                setReschedulingAppointmentId(null);
              }}
            />
          </div>
        )}

        {appointmentNotice && (
          <p className="form-message" role="status">
            {appointmentNotice}
          </p>
        )}

        {appointmentError && (
          <p className="form-message" role="alert">
            {appointmentError}
          </p>
        )}

        <div className="appointments-list">
          {appointments.map((appointment) => {
            const vehicle = vehicles.find((item) => item.id === appointment.vehicleId);
            const canManageAppointment =
              appointment.status !== 'cancelled' && Date.parse(appointment.startsAt) > now;

            return (
              <Card key={appointment.id}>
                <div className="appointment-card">
                  <div className="appointment-details">
                    <h3>{appointment.serviceName}</h3>

                    <p>
                      Автомобиль:{' '}
                      {vehicle ? `${vehicle.brand} ${vehicle.model}` : appointment.vehicleName} —{' '}
                      {vehicle?.licensePlate ?? appointment.licensePlate}
                    </p>

                    <p>
                      <strong>Описание проблемы:</strong> {appointment.problemDescription}
                    </p>

                    <p>Дата: {appointment.date}</p>
                    <p>
                      Время: {appointment.time} (Москва), пост №{appointment.bayId}
                    </p>
                  </div>

                  <div className="appointment-badge">
                    <Badge status={appointment.status}>
                      {bookingStatusLabels[appointment.status]}
                    </Badge>
                  </div>

                  {canManageAppointment && (
                    <div className="appointment-actions">
                      <Button
                        variant="secondary"
                        disabled={
                          appointmentAction.pending ||
                          appointmentList.loading ||
                          Boolean(appointmentList.error)
                        }
                        onClick={() => {
                          setReschedulingAppointmentId(appointment.id);
                          setIsAppointmentFormOpen(false);
                          setAppointmentNotice('');
                          setAppointmentError('');
                        }}
                      >
                        Перенести
                      </Button>

                      <Button
                        variant="danger"
                        disabled={
                          appointmentAction.pending ||
                          appointmentList.loading ||
                          Boolean(appointmentList.error)
                        }
                        onClick={() => handleCancelBooking(appointment.id)}
                      >
                        Отменить запись
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
        <LoadMore {...appointmentList} disabled={appointmentAction.pending} />
      </section>

      <section className="client-section" hidden={activeSection !== 'appointments'}>
        <h2>Каталог услуг</h2>

        <ApiListStatus {...serviceList} />
        {!serviceList.loading && !serviceList.error && availableServices.length === 0 && (
          <p>Сейчас нет доступных услуг для записи.</p>
        )}

        <div className="catalog-groups">
          {groupServices(availableServices).map((group) => (
            <section key={group.id ?? 'none'}>
              <h3>{group.name}</h3>
              <div className="client-grid">
                {group.services.map((service) => (
                  <Card key={service.id}>
                    <div className="service-card">
                      <h3>{service.name}</h3>

                      <p>{service.description}</p>

                      <div className="service-details">
                        <span>{service.price.toLocaleString('ru-RU')} ₽</span>

                        <span>{service.durationMinutes} мин.</span>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ))}
        </div>
      </section>

      {(activeSection === 'orders' || activeSection === 'history') && (
        <ClientOrdersSection historyOnly={activeSection === 'history'} />
      )}
    </div>
  );
}

export default ClientPage;
