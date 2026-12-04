import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { operationsApi } from '../../api/operations';
import { useAuth } from '../../context/AuthContext';

export default function NotificationNotice() {
  const { user, withAuth } = useAuth();
  const list = useQuery({
    queryKey: ['notifications', user?.id, 0],
    queryFn: ({ signal }) => withAuth((t) => operationsApi.notifications(t, 0, signal)),
    refetchInterval: 15000,
  });
  const unread = list.data?.items.some((n) => !n.readAt);
  return unread ? (
    <p className="form-message" role="status">
      <Link to="/notifications">Есть новые уведомления о записи или заказе</Link>
    </p>
  ) : null;
}
