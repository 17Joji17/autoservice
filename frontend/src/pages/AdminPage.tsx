import { useSearchParams } from 'react-router';
import { Badge, SectionTabs, Table, TableCell } from '../components/ui/Workspace';
import { useCallback, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import Card from '../components/ui/Card';
import Button from '../components/ui/Button';

import { adminCatalogApi, serviceCategoriesApi, type ServiceCategory } from '../api/adminCatalog';
import type { ServiceInput } from '../api/adminCatalog';
import type { CatalogService } from '../api/booking';
import { ApiError, apiErrorMessage } from '../api/client';
import ApiListStatus from '../components/ui/ApiListStatus';
import { useAuth } from '../context/AuthContext';
import { serviceSchema, type ServiceFormValues } from '../features/admin/adminSchemas';
import Select from '../components/ui/Select';
import CategorySection from '../features/admin/CategorySection';
import StaffSection from '../features/admin/StaffSection';
import { useApiList } from '../hooks/useApiList';
import { usePendingAction } from '../hooks/usePendingAction';

import './AdminPage.css';

type ServiceFormProps = {
  initialService?: CatalogService;
  categories: ServiceCategory[];
  disabled: boolean;
  onSave: (service: ServiceInput) => Promise<void>;
  onCancel: () => void;
};

function ServiceForm({ initialService, categories, onSave, onCancel, disabled }: ServiceFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceSchema),
    defaultValues: {
      name: initialService?.name ?? '',
      description: initialService?.description ?? '',
      price: initialService ? String(initialService.price) : '',
      durationMinutes: initialService ? String(initialService.durationMinutes) : '60',
      isAvailable: initialService?.isAvailable !== false,
    },
  });

  const [categoryId, setCategoryId] = useState(initialService?.categoryId?.toString() ?? '');
  const busy = disabled || isSubmitting;

  function onSubmit(data: ServiceFormValues) {
    return onSave({
      name: data.name,
      description: data.description,
      price: Number(data.price.replace(',', '.')),
      durationMinutes: Number(data.durationMinutes),
      isAvailable: data.isAvailable,
      categoryId:
        categoryId === (initialService?.categoryId?.toString() ?? '')
          ? undefined
          : categoryId
            ? Number(categoryId)
            : null,
    });
  }

  return (
    <Card>
      <form className="admin-service-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <h3>{initialService ? 'Редактирование услуги' : 'Добавление услуги'}</h3>

        <div className="admin-form-field">
          <label htmlFor="service-name">Название услуги</label>

          <input
            id="service-name"
            type="text"
            placeholder="Замена воздушного фильтра"
            disabled={busy}
            {...register('name')}
          />

          {errors.name && (
            <p className="admin-field-error" role="alert">
              {errors.name.message}
            </p>
          )}
        </div>

        <div className="admin-form-field">
          <label htmlFor="service-description">Описание</label>

          <textarea
            id="service-description"
            rows={3}
            placeholder="Описание выполняемой услуги"
            disabled={busy}
            {...register('description')}
          />

          {errors.description && (
            <p className="admin-field-error" role="alert">
              {errors.description.message}
            </p>
          )}
        </div>

        <div className="admin-form-grid">
          <div className="admin-form-field">
            <label htmlFor="service-price">Цена, ₽</label>

            <input
              id="service-price"
              type="text"
              inputMode="decimal"
              placeholder="2500"
              disabled={busy}
              {...register('price')}
            />

            {errors.price && (
              <p className="admin-field-error" role="alert">
                {errors.price.message}
              </p>
            )}
          </div>

          <div className="admin-form-field">
            <label htmlFor="service-duration">Продолжительность, мин.</label>

            <input
              id="service-duration"
              type="number"
              min="1"
              max="540"
              step="1"
              disabled={busy}
              {...register('durationMinutes')}
            />

            {errors.durationMinutes && (
              <p className="admin-field-error" role="alert">
                {errors.durationMinutes.message}
              </p>
            )}
          </div>
        </div>

        <Select
          label="Раздел каталога"
          value={categoryId}
          disabled={busy}
          onChange={(event) => setCategoryId(event.target.value)}
        >
          <option value="">Без раздела</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </Select>

        <label className="admin-checkbox">
          <input type="checkbox" disabled={busy} {...register('isAvailable')} />

          <span>Услуга доступна для записи</span>
        </label>

        <div className="admin-form-actions">
          <Button type="submit" disabled={busy}>
            {initialService ? 'Сохранить изменения' : 'Добавить услугу'}
          </Button>

          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}

type ServiceFilter = 'Все' | 'Доступные' | 'Недоступные';

function serviceErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 404) return 'Услуга больше недоступна.';
    if (error.status === 409) return 'Каталог изменился. Проверьте обновлённые данные.';
    if (error.status === 422)
      return 'Проверьте название, описание, цену и продолжительность услуги.';
  }
  return apiErrorMessage(error);
}

const adminTabs = [
  ['services', 'Услуги'],
  ['staff', 'Сотрудники'],
] as const;

function AdminPage() {
  const [params] = useSearchParams();
  const view = params.get('section') === 'staff' ? 'staff' : 'services';
  const { withAuth } = useAuth();
  const loadServices = useCallback(
    (signal: AbortSignal) => withAuth((token) => adminCatalogApi.list(token, signal)),
    [withAuth],
  );
  const serviceList = useApiList(loadServices, serviceErrorMessage);
  const services = serviceList.items;
  const categories = useApiList(serviceCategoriesApi.list);
  const action = usePendingAction();
  const unavailable = serviceList.loading || Boolean(serviceList.error);
  const busy = unavailable || action.pending;
  const categoryUnavailable = categories.loading || Boolean(categories.error);

  const [formMode, setFormMode] = useState<'create' | number | null>(null);

  const [filter, setFilter] = useState<ServiceFilter>('Все');

  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();

  const availableCount = services.filter((service) => service.isAvailable).length;

  const unavailableCount = services.length - availableCount;

  const filteredServices = services.filter((service) => {
    if (filter === 'Доступные') {
      return service.isAvailable;
    }

    if (filter === 'Недоступные') {
      return service.isAvailable === false;
    }

    return true;
  });

  const editingService =
    typeof formMode === 'number' ? services.find((service) => service.id === formMode) : undefined;

  function saveService(
    data: ServiceInput,
    id: number | undefined,
    onSuccess: (saved: CatalogService) => void,
  ) {
    return action.run(async () => {
      setFeedback(undefined);
      try {
        const saved = await withAuth((token) =>
          id === undefined
            ? adminCatalogApi.create(token, data)
            : adminCatalogApi.update(token, id, data),
        );
        serviceList.setItems((items) =>
          [...items.filter((item) => item.id !== saved.id), saved].sort((a, b) =>
            a.name.localeCompare(b.name, 'ru'),
          ),
        );
        onSuccess(saved);
      } catch (error) {
        setFeedback({ message: serviceErrorMessage(error), error: true });
        if (error instanceof ApiError && (error.status === 404 || error.status === 409))
          serviceList.retry();
      }
    });
  }

  function handleSaveService(data: ServiceInput) {
    const id = typeof formMode === 'number' ? formMode : undefined;
    return saveService(data, id, () => {
      setFormMode(null);
      setFeedback({
        message: id === undefined ? 'Услуга успешно добавлена.' : 'Услуга успешно обновлена.',
      });
    });
  }

  function handleToggleAvailability({
    id,
    name,
    description,
    price,
    durationMinutes,
    isAvailable,
  }: CatalogService) {
    return saveService(
      { name, description, price, durationMinutes, isAvailable: !isAvailable },
      id,
      (saved) =>
        setFeedback({
          message: saved.isAvailable
            ? `Услуга «${saved.name}» теперь доступна.`
            : `Услуга «${saved.name}» стала недоступна для записи.`,
        }),
    );
  }

  return (
    <div className="admin-page">
      <div className="admin-heading">
        <h1>{view === 'staff' ? 'Сотрудники' : 'Управление услугами'}</h1>

        <p>Управление каталогом услуг и сотрудниками автосервиса</p>
      </div>

      <SectionTabs label="Администрирование" path="/admin" active={view} items={adminTabs} />
      <div className="admin-summary" hidden={view !== 'services'}>
        <Card>
          <h3>Всего услуг</h3>

          <div className="admin-summary-number">{unavailable ? '—' : services.length}</div>
        </Card>

        <Card>
          <h3>Доступные</h3>

          <div className="admin-summary-number">{unavailable ? '—' : availableCount}</div>
        </Card>

        <Card>
          <h3>Недоступные</h3>

          <div className="admin-summary-number">{unavailable ? '—' : unavailableCount}</div>
        </Card>
      </div>

      <section className="admin-section" hidden={view !== 'services'}>
        <div className="admin-section-heading">
          <h2>Каталог услуг</h2>

          <Button
            disabled={busy}
            onClick={() => {
              setFormMode(formMode === 'create' ? null : 'create');

              setFeedback(undefined);
            }}
          >
            {formMode === 'create' ? 'Закрыть форму' : '+ Добавить услугу'}
          </Button>
        </div>

        <ApiListStatus {...serviceList} disabled={action.pending} />
        <div id="catalog-form" />

        {(formMode === 'create' || editingService) && (
          <ServiceForm
            key={formMode}
            initialService={editingService}
            categories={categories.items}
            disabled={busy || categoryUnavailable}
            onSave={handleSaveService}
            onCancel={() => setFormMode(null)}
          />
        )}

        {feedback && (
          <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
            {feedback.message}
          </p>
        )}

        <div className="admin-filters">
          {(['Все', 'Доступные', 'Недоступные'] as ServiceFilter[]).map((item) => (
            <Button
              key={item}
              variant={filter === item ? 'primary' : 'secondary'}
              onClick={() => setFilter(item)}
            >
              {item}
            </Button>
          ))}
        </div>

        <div className="admin-services-list">
          {unavailable ? null : filteredServices.length === 0 ? (
            <Card>
              <p>
                {services.length === 0
                  ? 'Услуги пока не добавлены.'
                  : 'Услуги с выбранным статусом отсутствуют.'}
              </p>
            </Card>
          ) : (
            <Table
              label="Каталог услуг"
              headers={['Услуга', 'Цена', 'Длительность', 'Доступность', 'Действия']}
            >
              {filteredServices.map((service) => (
                <tr role="row" key={service.id}>
                  <TableCell label="Услуга">
                    <strong>{service.name}</strong>
                    <small>{service.description}</small>
                    <small>{service.categoryName ?? 'Без раздела'}</small>
                  </TableCell>
                  <TableCell label="Цена">{service.price.toLocaleString('ru-RU')} ₽</TableCell>
                  <TableCell label="Длительность">{service.durationMinutes} мин.</TableCell>
                  <TableCell label="Доступность">
                    <Badge status={service.isAvailable ? 'available' : 'unavailable'}>
                      {service.isAvailable ? 'Доступна' : 'Недоступна'}
                    </Badge>
                  </TableCell>
                  <TableCell label="Действия">
                    <div className="table-actions">
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setFormMode(service.id);
                          setFeedback(undefined);
                          document
                            .getElementById('catalog-form')
                            ?.scrollIntoView({ block: 'nearest' });
                        }}
                      >
                        Редактировать
                      </Button>
                      <Button
                        variant={service.isAvailable ? 'warning' : 'success'}
                        disabled={busy || formMode === service.id}
                        onClick={() => handleToggleAvailability(service)}
                      >
                        {service.isAvailable ? 'Отключить' : 'Включить'}
                      </Button>
                    </div>
                  </TableCell>
                </tr>
              ))}
            </Table>
          )}
        </div>
      </section>
      <div hidden={view !== 'services'}>
        <CategorySection list={categories} onSaved={serviceList.retry} />
      </div>
      <div hidden={view !== 'staff'}>
        <StaffSection />
      </div>
    </div>
  );
}

export default AdminPage;
