import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { operationsApi } from '../api/operations';
import { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Card from '../components/ui/Card';
import { Table, TableCell } from '../components/ui/Workspace';

export default function InventoryPage() {
  const { user, withAuth } = useAuth();
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState('');
  const [offset, setOffset] = useState(0);
  const stock = useQuery({
    queryKey: ['inventory', user?.id],
    queryFn: ({ signal }) => withAuth((t) => operationsApi.inventory(t, signal)),
  });
  const movements = useQuery({
    queryKey: ['movements', user?.id, selected, offset],
    enabled: Boolean(selected),
    queryFn: ({ signal }) =>
      withAuth((t) => operationsApi.movements(t, Number(selected), offset, signal)),
  });
  async function submit(event: React.FormEvent<HTMLFormElement>, adjust: boolean) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setMessage('');
    try {
      if (adjust)
        await withAuth((t) =>
          operationsApi.adjustPart(
            t,
            Number(selected),
            Number(data.get('quantity')),
            String(data.get('note')),
          ),
        );
      else
        await withAuth((t) =>
          operationsApi.createPart(t, {
            name: String(data.get('name')),
            sku: String(data.get('sku')),
            quantity: Number(data.get('quantity')),
            unitPrice: Number(data.get('price')),
          }),
        );
      form.reset();
      setMessage('Остатки обновлены.');
      await stock.refetch();
      if (selected) await movements.refetch();
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="admin-section">
      <h1>Склад запчастей</h1>
      <p>
        Поля со знаком * обязательны. Расход по заказу и возврат при отмене учитываются
        автоматически.
      </p>
      {message && <p role="status">{message}</p>}
      {stock.error && <p role="alert">{apiErrorMessage(stock.error)}</p>}
      <Button variant="secondary" disabled={stock.isFetching} onClick={() => void stock.refetch()}>
        Обновить склад
      </Button>
      <Card>
        <form className="vehicle-form" onSubmit={(e) => void submit(e, false)}>
          <h2>Новая запчасть</h2>
          <div className="vehicle-form-grid">
            <Input name="name" label="Название" minLength={2} maxLength={150} />
            <Input name="sku" label="Артикул" maxLength={80} />
            <Input
              name="quantity"
              label="Начальный остаток, шт."
              type="number"
              min="0"
              max="1000000000"
              step="1"
              defaultValue="0"
            />
            <Input
              name="price"
              label="Цена за единицу, ₽"
              type="number"
              min="0.01"
              max="10000000"
              step="0.01"
            />
          </div>
          <Button type="submit" disabled={pending}>
            Добавить запчасть
          </Button>
        </form>
      </Card>
      <Table label="Остатки" headers={['Название', 'Артикул', 'Остаток', 'Цена']}>
        {(stock.data ?? []).map((p) => (
          <tr key={p.id}>
            <TableCell label="Название">{p.name}</TableCell>
            <TableCell label="Артикул">{p.sku}</TableCell>
            <TableCell label="Остаток">{p.quantity} шт.</TableCell>
            <TableCell label="Цена">{p.unitPrice.toLocaleString('ru-RU')} ₽</TableCell>
          </tr>
        ))}
      </Table>
      <Card>
        <h2>Приход и корректировка</h2>
        <Select
          label="Запчасть"
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">Выберите запчасть</option>
          {(stock.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {p.sku}
            </option>
          ))}
        </Select>
        {selected && (
          <form className="vehicle-form" onSubmit={(e) => void submit(e, true)}>
            <Input
              label="Изменение количества, шт."
              name="quantity"
              type="number"
              min="-1000000"
              max="1000000"
              step="1"
              hint="Положительное число — приход, отрицательное — списание."
            />
            <Input name="note" label="Причина" minLength={2} maxLength={500} />
            <Button type="submit" disabled={pending}>
              Сохранить движение
            </Button>
          </form>
        )}
      </Card>
      {selected && (
        <Card>
          <h2>Журнал движений</h2>
          {movements.error && <p role="alert">{apiErrorMessage(movements.error)}</p>}
          <ul>
            {movements.data?.items.map((m) => (
              <li key={m.id}>
                {new Date(m.createdAt).toLocaleString('ru-RU')} · {m.quantity > 0 ? '+' : ''}
                {m.quantity} шт. · {m.note}
                {m.orderId && ` · Заказ №${m.orderId}`}
              </li>
            ))}
          </ul>
          <Button
            disabled={offset === 0 || movements.isFetching}
            onClick={() => setOffset(Math.max(0, offset - 50))}
          >
            Предыдущие
          </Button>
          <Button
            disabled={!movements.data?.hasMore || movements.isFetching}
            onClick={() => setOffset(offset + 50)}
          >
            Следующие
          </Button>
        </Card>
      )}
    </section>
  );
}
