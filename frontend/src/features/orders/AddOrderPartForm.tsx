import StockPartPicker from './StockPartPicker';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';

import type { OrderLineInput } from '../../api/orders';

import { orderPartSchema, type OrderPartFormData } from './orderPartSchema';

type AddOrderPartFormProps = {
  onSave: (part: OrderLineInput) => void | Promise<void>;
  disabled?: boolean;
  onCancel: () => void;
};

function AddOrderPartForm({ onSave, onCancel, disabled }: AddOrderPartFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OrderPartFormData>({
    resolver: zodResolver(orderPartSchema),
    mode: 'onSubmit',
    defaultValues: {
      name: '',
      quantity: '1',
      unitPrice: '',
    },
  });

  const busy = disabled || isSubmitting;

  function onSubmit(data: OrderPartFormData) {
    return onSave({
      name: data.name,
      quantity: Number(data.quantity),
      unitPrice: Number(data.unitPrice),
    });
  }

  return (
    <Card>
      <StockPartPicker onSave={onSave} disabled={disabled || isSubmitting} />
      <p>Или добавьте деталь, приобретённую вне склада:</p>
      <form className="vehicle-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <h3>Добавление запчасти</h3>

        <div className="vehicle-form-grid">
          <Input
            label="Название запчасти"
            placeholder="Масляный фильтр"
            error={errors.name?.message}
            disabled={busy}
            {...register('name')}
          />

          <Input
            label="Количество"
            type="number"
            min="1"
            step="1"
            error={errors.quantity?.message}
            disabled={busy}
            {...register('quantity')}
          />

          <Input
            label="Цена за единицу, ₽"
            type="number"
            min="0.01"
            step="0.01"
            placeholder="800"
            error={errors.unitPrice?.message}
            disabled={busy}
            {...register('unitPrice')}
          />
        </div>

        <div className="vehicle-form-actions">
          <Button type="submit" disabled={busy}>
            Добавить запчасть
          </Button>

          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default AddOrderPartForm;
