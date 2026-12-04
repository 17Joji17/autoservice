import { useId } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import type { CatalogService } from '../../api/booking';
import { groupServices } from './serviceGroups';

type BookingServiceSelectProps = {
  services: CatalogService[];
  field: UseFormRegisterReturn<'serviceId'>;
  disabled: boolean;
  error?: string;
};

export default function BookingServiceSelect({
  services,
  field,
  disabled,
  error,
}: BookingServiceSelectProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const groups = groupServices(services);

  return (
    <fieldset
      className="booking-choice"
      disabled={disabled}
      aria-describedby={error ? errorId : undefined}
    >
      <legend>
        Услуга <span aria-hidden="true">*</span>
      </legend>
      {groups.length === 0 && <p>Сейчас нет услуг, доступных для записи.</p>}
      <div className="booking-service-groups">
        {groups.map((group) => {
          const groupId = `${id}-category-${group.id ?? 'none'}`;
          return (
            <section key={group.id ?? 'none'} aria-labelledby={groupId}>
              <h4 id={groupId}>{group.name}</h4>
              <div className="booking-service-grid">
                {group.services.map((service) => (
                  <label key={service.id} className="booking-option booking-service-option">
                    <input
                      type="radio"
                      required
                      aria-required="true"
                      value={service.id}
                      {...field}
                      aria-invalid={Boolean(error)}
                      aria-describedby={groupId}
                    />
                    <span className="booking-service-details">
                      <strong>{service.name}</strong>
                      {service.categoryName && <small>{service.categoryName}</small>}
                      {service.description && (
                        <span className="booking-service-description">{service.description}</span>
                      )}
                      <span className="booking-service-meta">
                        <strong>{service.price.toLocaleString('ru-RU')} ₽</strong>
                        <span>{service.durationMinutes} мин.</span>
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {error && (
        <p className="ui-error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
