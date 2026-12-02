import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';

import type { OrderLineInput } from '../../api/orders';

import { orderWorkSchema, type OrderWorkFormData } from './orderWorkSchema';

type AddOrderWorkFormProps = {
  onSave: (work: OrderLineInput) => void | Promise<void>;
  disabled?: boolean;
  onCancel: () => void;
};

function AddOrderWorkForm({ onSave, onCancel, disabled }: AddOrderWorkFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OrderWorkFormData>({
    resolver: zodResolver(orderWorkSchema),
    mode: 'onSubmit',
    defaultValues: {
      name: '',
      quantity: '1',
      unitPrice: '',
    },
  });

  const busy = disabled || isSubmitting;

  function onSubmit(data: OrderWorkFormData) {
    return onSave({
      name: data.name,
      quantity: Number(data.quantity),
      unitPrice: Number(data.unitPrice),
    });
  }

  return (
    <Card>
      <form className="vehicle-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <h3>Добавление работы</h3>

        <div className="vehicle-form-grid">
          <Input
            label="Название работы"
            placeholder="Замена моторного масла"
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
            placeholder="2500"
            error={errors.unitPrice?.message}
            disabled={busy}
            {...register('unitPrice')}
          />
        </div>

        <div className="vehicle-form-actions">
          <Button type="submit" disabled={busy}>
            Добавить работу
          </Button>

          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default AddOrderWorkForm;
