import { useState } from 'react';
import type { StaffMember } from '../../api/staff';
import { staffApi } from '../../api/staff';
import { apiErrorMessage } from '../../api/client';
import { useAuth, roleInfo } from '../../context/AuthContext';
import { staffRoles } from './adminSchemas';
import Input from '../../components/ui/Input';
import Select from '../../components/ui/Select';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';

export default function EditStaffForm({
  member,
  onSaved,
  onCancel,
}: {
  member: StaffMember;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { user, withAuth } = useAuth();
  const [data, setData] = useState({
    name: member.name,
    email: member.email,
    phone: member.phone,
    role: member.role,
    isActive: member.isActive !== false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Card>
      <form
        className="vehicle-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await withAuth((t) => staffApi.update(t, member.id, data));
            onSaved();
          } catch (reason) {
            setError(apiErrorMessage(reason));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3>Редактирование сотрудника</h3>
        <Input
          required
          label="Имя"
          value={data.name}
          onChange={(e) => setData({ ...data, name: e.target.value })}
          disabled={busy}
        />
        <Input
          required
          label="Email"
          type="email"
          value={data.email}
          onChange={(e) => setData({ ...data, email: e.target.value })}
          disabled={busy}
        />
        <Input
          required
          label="Телефон"
          type="tel"
          value={data.phone}
          onChange={(e) => setData({ ...data, phone: e.target.value })}
          disabled={busy}
        />
        <Select
          required
          label="Роль"
          value={data.role}
          onChange={(e) => setData({ ...data, role: e.target.value as StaffMember['role'] })}
          disabled={busy || member.id === user?.id}
        >
          {staffRoles.map((r) => (
            <option key={r} value={r}>
              {roleInfo[r].label}
            </option>
          ))}
        </Select>
        <label>
          <input
            type="checkbox"
            checked={data.isActive}
            onChange={(e) => setData({ ...data, isActive: e.target.checked })}
            disabled={busy || member.id === user?.id}
          />{' '}
          Учётная запись активна
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="vehicle-form-actions">
          <Button type="submit" disabled={busy}>
            Сохранить сотрудника
          </Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}
