import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { operationsApi } from '../../api/operations';
import { apiErrorMessage } from '../../api/client';
import type { OrderLineInput } from '../../api/orders';
import { useAuth } from '../../context/AuthContext';
import Select from '../../components/ui/Select';
import Input from '../../components/ui/Input';
import Button from '../../components/ui/Button';

export default function StockPartPicker({
  onSave,
  disabled,
}: {
  onSave: (part: OrderLineInput) => void | Promise<void>;
  disabled?: boolean;
}) {
  const { user, withAuth } = useAuth();
  const stock = useQuery({
    queryKey: ['inventory', user?.id],
    queryFn: ({ signal }) => withAuth((t) => operationsApi.inventory(t, signal)),
  });
  const [id, setId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const part = stock.data?.find((p) => String(p.id) === id);
  return (
    <form
      className="vehicle-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!part || busy) return;
        setBusy(true);
        setError('');
        try {
          await onSave({
            inventoryPartId: part.id,
            name: part.name,
            quantity: Number(quantity),
            unitPrice: part.unitPrice,
          });
          await stock.refetch();
        } catch (reason) {
          setError(apiErrorMessage(reason));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h3>Добавить запчасть со склада</h3>
      <Select
        required
        label="Запчасть на складе"
        value={id}
        onChange={(e) => setId(e.target.value)}
        disabled={disabled || busy}
      >
        <option value="">Выберите запчасть</option>
        {stock.data?.map((p) => (
          <option key={p.id} value={p.id} disabled={p.quantity === 0}>
            {p.name} · {p.sku} · {p.quantity} шт. · {p.unitPrice} ₽
          </option>
        ))}
      </Select>
      <Input
        required
        label="Количество"
        type="number"
        min="1"
        max={Math.min(part?.quantity ?? 0, 1000)}
        step="1"
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
        disabled={disabled || busy}
      />
      {(error || stock.error) && <p role="alert">{error || apiErrorMessage(stock.error)}</p>}
      <Button type="submit" disabled={disabled || busy || !part}>
        Списать в заказ
      </Button>
    </form>
  );
}
