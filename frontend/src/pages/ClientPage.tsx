import { useCallback, useEffect, useState } from 'react';

import { bookingApi } from '../api/booking';
import type { Booking, BookingInput, BookingSlot, VehicleInput } from '../api/booking';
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
  bookingErrorMessage,
  bookingStatusLabels,
  slotKey,
} from '../features/client/bookingDetails';
import { useApiList } from '../hooks/useApiList';
import { usePendingAction } from '../hooks/usePendingAction';
import ClientOrdersSection from '../features/orders/ClientOrdersSection';

import './ClientPage.css';

async function confirmAvailability(slot: BookingSlot, serviceId: number) {
  const { slots } = await bookingApi.getAvailability(slot.date, serviceId);
  if (!slots.some((candidate) => slotKey(candidate) === slotKey(slot))) {
    throw new ApiError(409, 'conflict', 'Selected slot is no longer available');
  }
}

function ClientPage() {
  const { user, withAuth } = useAuth();
  const loadVehicles = useCallback(
    (signal: AbortSignal) => withAuth((token) => bookingApi.listVehicles(token, signal)),
    [withAuth],
  );
  const loadAppointments = useCallback(
    (signal: AbortSignal) => withAuth((token) => bookingApi.listAppointments(token, signal)),
    [withAuth],
  );

  const vehicleList = useApiList(loadVehicles, bookingErrorMessage);
  const serviceList = useApiList(bookingApi.listServices, bookingErrorMessage);
  const appointmentList = useApiList(loadAppointments, bookingErrorMessage);
  const vehicles = vehicleList.items;
  const availableServices = serviceList.items;
  const appointments = appointmentList.items;
  const vehicleAction = usePendingAction();
  const appointmentAction = usePendingAction();

  const [isAddFormOpen, setIsAddFormOpen] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<number | null>(null);
  const [isAppointmentFormOpen, setIsAppointmentFormOpen] = useState(false);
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

  function storeAppointment(saved: Booking) {
    appointmentList.setItems((items) =>
      [saved, ...items.filter((item) => item.id !== saved.id)]
        .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
        .slice(0, 200),
    );
  }

  function handleSaveAppointment(data: BookingInput) {
    return appointmentAction.run(async () => {
      await confirmAvailability(data, data.serviceId);
      const saved = await withAuth((token) => bookingApi.createAppointment(token, data));
      storeAppointment(saved);
      setIsAppointmentFormOpen(false);
      setAppointmentNotice('Запись успешно создана');
    });
  }

  function handleRescheduleAppointment(slot: BookingSlot) {
    const appointment = reschedulingAppointment;
    if (!appointment) return Promise.resolve();

    return appointmentAction.run(async () => {
      try {
        await confirmAvailability(slot, appointment.serviceId);
        const saved = await withAuth((token) =>
          bookingApi.rescheduleAppointment(token, appointment.id, slot),
        );
        storeAppointment(saved);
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
        const saved = await withAuth((token) => bookingApi.cancelAppointment(token, appointmentId));
        storeAppointment(saved);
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

  return (
    <div className="client-page">
      <div className="client-heading">
        <div>
          <h1>Личный кабинет</h1>
          <p>Добро пожаловать, {user?.name}!</p>
        </div>
      </div>

      <div className="client-summary">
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
            {appointmentList.loading || appointmentList.error ? '—' : appointments.length}
          </div>

          <p>Всего записей</p>
        </Card>
      </div>

      <ProfileSection />

      <section className="client-section">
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
          {vehicles.map((vehicle) => (
            <Card key={vehicle.id}>
              <div className="vehicle-card">
                <h3>
                  {vehicle.brand} {vehicle.model}
                </h3>

                <p>Год выпуска: {vehicle.year}</p>
                <p>Госномер: {vehicle.licensePlate}</p>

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
            </Card>
          ))}
        </div>
      </section>

      <section className="client-section">
        <h2>Каталог услуг</h2>

        <ApiListStatus {...serviceList} />
        {!serviceList.loading && !serviceList.error && availableServices.length === 0 && (
          <p>Сейчас нет доступных услуг для записи.</p>
        )}

        <div className="client-grid">
          {availableServices.map((service) => (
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

      <section className="client-section">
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
                  <div>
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

                  <div className="appointment-actions">
                    <span className="appointment-status">
                      {bookingStatusLabels[appointment.status]}
                    </span>

                    {canManageAppointment && (
                      <>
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
                          variant="secondary"
                          disabled={
                            appointmentAction.pending ||
                            appointmentList.loading ||
                            Boolean(appointmentList.error)
                          }
                          onClick={() => handleCancelBooking(appointment.id)}
                        >
                          Отменить запись
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      </section>

      <ClientOrdersSection />
    </div>
  );
}

export default ClientPage;
