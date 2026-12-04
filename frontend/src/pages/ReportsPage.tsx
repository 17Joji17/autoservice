import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { operationsApi } from '../api/operations';
import { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { moscowDate } from '../features/client/bookingDetails';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card from '../components/ui/Card';
import { Table, TableCell } from '../components/ui/Workspace';

export default function ReportsPage() {
  const { user, withAuth } = useAuth();
  const [from, setFrom] = useState(() => moscowDate().slice(0, 8) + '01');
  const [to, setTo] = useState(moscowDate);
  const valid = Boolean(from && to && from <= to);
  const report = useQuery({
    queryKey: ['reports', user?.id, from, to],
    enabled: valid,
    queryFn: ({ signal }) => withAuth((t) => operationsApi.report(t, from, to, signal)),
  });
  const data = report.data;
  return (
    <section className="admin-section">
      <h1>Статистика автосервиса</h1>
      <div className="vehicle-form-grid">
        <Input
          required
          label="Начало периода"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          required
          label="Конец периода"
          type="date"
          min={from}
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      {!valid && <p role="alert">Выберите корректный период.</p>}
      <Button disabled={!valid || report.isFetching} onClick={() => void report.refetch()}>
        Обновить статистику
      </Button>
      {report.error && <p role="alert">{apiErrorMessage(report.error)}</p>}
      {report.isFetching && <p role="status">Загружаем статистику…</p>}
      {data && (
        <>
          <div className="vehicle-form-grid">
            <Card>
              <h2>Записи</h2>
              <strong>{data.appointments}</strong>
            </Card>
            <Card>
              <h2>Заказы</h2>
              <strong>{data.orders}</strong>
            </Card>
            <Card>
              <h2>Завершено</h2>
              <strong>{data.completedOrders}</strong>
            </Card>
            <Card>
              <h2>Выручка</h2>
              <strong>{data.revenue.toLocaleString('ru-RU')} ₽</strong>
            </Card>
          </div>
          <p>
            Записи считаются по дате обслуживания, заказы — по дате создания. Выручка — стоимость
            завершённых за период заказов; отменённые заказы не учитываются.
          </p>
          <h2>Популярные услуги</h2>
          <Table label="Популярные услуги" headers={['Услуга', 'Заказы']}>
            {data.popularServices.map((s) => (
              <tr key={s.serviceId}>
                <TableCell label="Услуга">{s.name}</TableCell>
                <TableCell label="Заказы">{s.orders}</TableCell>
              </tr>
            ))}
          </Table>
          <h2>Загрузка сотрудников</h2>
          <Table
            label="Загрузка сотрудников"
            headers={['Механик', 'Ожидает', 'В работе', 'Выполнено']}
          >
            {data.employees.map((e) => (
              <tr key={e.id}>
                <TableCell label="Механик">{e.name}</TableCell>
                <TableCell label="Ожидает">{e.pending}</TableCell>
                <TableCell label="В работе">{e.inProgress}</TableCell>
                <TableCell label="Выполнено">{e.completed}</TableCell>
              </tr>
            ))}
          </Table>
        </>
      )}
    </section>
  );
}
