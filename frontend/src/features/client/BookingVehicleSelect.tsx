import { useId } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import type { Vehicle } from './types';
import type { VehiclePhotoCache } from './vehiclePhotoData';
import VehiclePhoto from './VehiclePhoto';

export default function BookingVehicleSelect({
  vehicles,
  cache,
  field,
  disabled,
  error,
}: {
  vehicles: Vehicle[];
  cache: VehiclePhotoCache;
  field: UseFormRegisterReturn<'vehicleId'>;
  disabled: boolean;
  error?: string;
}) {
  const feedbackId = useId();
  return (
    <fieldset
      className="booking-choice"
      disabled={disabled}
      aria-describedby={error ? feedbackId : undefined}
    >
      <legend>
        Автомобиль <span aria-hidden="true">*</span>
      </legend>
      <div className="client-grid">
        {vehicles.map((vehicle) => (
          <label key={vehicle.id} className="ui-card vehicle-card booking-vehicle-option">
            <span className="vehicle-card-details">
              <strong className="vehicle-card-name">
                <input
                  type="radio"
                  required
                  aria-required="true"
                  value={vehicle.id}
                  {...field}
                  aria-invalid={Boolean(error)}
                />
                <span>
                  {vehicle.brand} {vehicle.model}
                </span>
              </strong>
              <span className="vehicle-card-info">Год выпуска: {vehicle.year}</span>
              <span className="vehicle-card-info">Госномер: {vehicle.licensePlate}</span>
            </span>
            <VehiclePhoto vehicle={vehicle} cache={cache} />
          </label>
        ))}
      </div>
      {error && (
        <p className="ui-error" id={feedbackId} role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}
