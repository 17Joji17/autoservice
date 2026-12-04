import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { operationsApi } from '../api/operations';
import { apiErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import './NotificationsPage.css';

export default function NotificationsPage() {
  const { user, withAuth } = useAuth();
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const list = useQuery({
    queryKey: ['notifications', user?.id, offset],
    queryFn: ({ signal }) => withAuth((t) => operationsApi.notifications(t, offset, signal)),
    refetchInterval: offset === 0 ? 15000 : false,
  });
  async function read(id: number) {
    setPending(true);
    setError('');
    try {
      await withAuth((t) => operationsApi.readNotification(t, id));
      await list.refetch();
    } catch (e) {
      setError(apiErrorMessage(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="client-section notifications-page">
      <h1>Уведомления</h1>
      <p>Новые изменения появляются автоматически каждые 15 секунд.</p>
      <Button disabled={list.isFetching} onClick={() => void list.refetch()}>
        Обновить уведомления
      </Button>
      {(error || list.error) && <p role="alert">{error || apiErrorMessage(list.error)}</p>}
      {list.isPending && <p role="status">Загружаем уведомления…</p>}
      {list.data?.items.length === 0 && <p>Уведомлений пока нет.</p>}
      {list.data?.items.map((n) => (
        <Card key={n.id} className="notification-card">
          <h2>
            {n.message}
            {!n.readAt && ' · Новое'}
          </h2>
          <p>{new Date(n.createdAt).toLocaleString('ru-RU')}</p>
          <div className="notification-actions">
            <Link to={n.orderId ? '/client?section=orders' : '/client?section=appointments'}>
              {n.orderId ? `Заказ №${n.orderId}` : `Запись №${n.appointmentId}`}
            </Link>
            {!n.readAt && (
              <Button disabled={pending} onClick={() => void read(n.id)}>
                Прочитано
              </Button>
            )}
          </div>
        </Card>
      ))}
      <div className="notification-actions">
        <Button
          disabled={offset === 0 || list.isFetching}
          onClick={() => setOffset(Math.max(0, offset - 50))}
        >
          Предыдущие
        </Button>
        <Button
          disabled={!list.data?.hasMore || list.isFetching}
          onClick={() => setOffset(offset + 50)}
        >
          Следующие
        </Button>
      </div>
    </section>
  );
}
