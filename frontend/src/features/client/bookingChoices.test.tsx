import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { CatalogService } from '../../api/booking';
import BookingServiceSelect from './BookingServiceSelect';
import BookingSlotSelect from './BookingSlotSelect';
import BookingVehicleSelect from './BookingVehicleSelect';
import { createVehiclePhotoCache } from './vehiclePhotoData';

it('renders a placeholder and a vehicle ID for each native radio option', () => {
  const fetchPhoto = vi.fn();
  const vehicle = {
    id: 12,
    brand: 'Toyota',
    model: 'Camry',
    year: 2020,
    licensePlate: 'А123ВС77',
    photoVersion: null,
  };
  const markup = renderToStaticMarkup(
    <BookingVehicleSelect
      vehicles={[vehicle, { ...vehicle, id: 18 }]}
      cache={createVehiclePhotoCache(fetchPhoto)}
      field={{ name: 'vehicleId', onChange: vi.fn(), onBlur: vi.fn(), ref: vi.fn() }}
      disabled={false}
    />,
  );
  expect(markup).toContain('Без фото');
  expect(markup).toContain('name="vehicleId" value="12"');
  expect(markup).toContain('name="vehicleId" value="18"');
  expect(fetchPhoto).not.toHaveBeenCalled();
});

it('renders same-time slots on different bays as distinct values of one radio group', () => {
  const markup = renderToStaticMarkup(
    <BookingSlotSelect
      disabled={false}
      field={{ name: 'slot', onChange: vi.fn(), onBlur: vi.fn(), ref: vi.fn() }}
      availability={{
        slots: [
          { time: '10:00', bayId: 1 },
          { time: '10:00', bayId: 2 },
        ],
        loading: false,
        ready: true,
        error: '',
        refresh: vi.fn(),
        findSlot: vi.fn(),
        submitError: vi.fn(),
      }}
    />,
  );
  expect(markup).toContain('name="slot" value="10:00/1"');
  expect(markup).toContain('name="slot" value="10:00/2"');
  expect(markup).toContain('Пост №1');
  expect(markup).toContain('Пост №2');
});

it('shows only bookable service cards with server IDs, details and category headers', () => {
  const service: CatalogService = {
    id: 8,
    name: 'Проверка двигателя',
    description: 'Диагностика электронных систем',
    isAvailable: true,
    categoryId: 5,
    categoryName: 'Диагностика',
    price: 950,
    durationMinutes: 45,
  };
  const markup = renderToStaticMarkup(
    <BookingServiceSelect
      services={[
        service,
        { ...service, id: 9, name: 'Осмотр', categoryId: null, categoryName: null },
        {
          ...service,
          id: 10,
          name: 'Бывшая услуга',
          categoryName: 'Пустая категория',
          categoryId: 6,
          isAvailable: false,
        },
      ]}
      disabled={false}
      field={{ name: 'serviceId', onChange: vi.fn(), onBlur: vi.fn(), ref: vi.fn() }}
    />,
  );
  expect(markup).toContain('Диагностика</h4>');
  expect(markup).toContain('Без раздела</h4>');
  expect(markup).toContain('Диагностика электронных систем');
  expect(markup).toContain('950 ₽');
  expect(markup).toContain('45 мин.');
  expect(markup).toContain('name="serviceId" value="8"');
  expect(markup).toContain('name="serviceId" value="9"');
  expect(markup).not.toContain('value="10"');
  expect(markup).not.toContain('Пустая категория');
});

it('groups interleaved availability by numbered bay with chronological times in each', () => {
  const markup = renderToStaticMarkup(
    <BookingSlotSelect
      disabled={false}
      field={{ name: 'slot', onChange: vi.fn(), onBlur: vi.fn(), ref: vi.fn() }}
      availability={{
        slots: [
          { time: '10:30', bayId: 12 },
          { time: '11:00', bayId: 3 },
          { time: '09:00', bayId: 12 },
          { time: '09:00', bayId: 3 },
        ],
        loading: false,
        ready: true,
        error: '',
        refresh: vi.fn(),
        findSlot: vi.fn(),
        submitError: vi.fn(),
      }}
    />,
  );
  const bays = markup.split('<section').slice(1);
  expect(bays).toHaveLength(2);
  expect(bays[0]).toContain('Пост №3</h4>');
  expect(bays[1]).toContain('Пост №12</h4>');
  expect(
    bays.map((bay) => [...bay.matchAll(/name="slot" value="([^"]+)"/g)].map((match) => match[1])),
  ).toEqual([
    ['09:00/3', '11:00/3'],
    ['09:00/12', '10:30/12'],
  ]);
});

it('shows the empty-date message without rendering any bay with no slots', () => {
  const markup = renderToStaticMarkup(
    <BookingSlotSelect
      disabled={false}
      field={{ name: 'slot', onChange: vi.fn(), onBlur: vi.fn(), ref: vi.fn() }}
      availability={{
        slots: [],
        loading: false,
        ready: true,
        error: '',
        refresh: vi.fn(),
        findSlot: vi.fn(),
        submitError: vi.fn(),
      }}
    />,
  );
  expect(markup).toContain('На выбранную дату нет свободных интервалов.');
  expect(markup).not.toContain('booking-bay');
});
