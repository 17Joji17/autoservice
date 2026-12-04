import { Table, TableCell } from '../../components/ui/Workspace';
import { useCallback, useState } from 'react';
import { staffApi } from '../../api/staff';
import type { StaffInput } from '../../api/staff';
import { ApiError, apiErrorMessage } from '../../api/client';
import ApiListStatus from '../../components/ui/ApiListStatus';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { roleInfo, useAuth } from '../../context/AuthContext';
import { useApiList } from '../../hooks/useApiList';
import { usePendingAction } from '../../hooks/usePendingAction';
import StaffForm from './StaffForm';
import EditStaffForm from './EditStaffForm';
import type { StaffMember } from '../../api/staff';

function staffErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 422) {
    return 'Проверьте имя, email, телефон, пароль и роль сотрудника.';
  }
  return apiErrorMessage(error);
}

export default function StaffSection() {
  const { withAuth } = useAuth();
  const loadStaff = useCallback(
    (signal: AbortSignal) => withAuth((token) => staffApi.list(token, signal)),
    [withAuth],
  );
  const staff = useApiList(loadStaff, staffErrorMessage);
  const action = usePendingAction();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember>();
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean }>();

  function saveStaff(data: StaffInput) {
    return action.run(async () => {
      setFeedback(undefined);
      try {
        const created = await withAuth((token) => staffApi.create(token, data));
        staff.setItems((items) =>
          [...items, created].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
        );
        setFormOpen(false);
        setFeedback({ message: `Сотрудник «${created.name}» создан.` });
      } catch (error) {
        setFeedback({ message: staffErrorMessage(error), error: true });
        if (error instanceof ApiError && error.status === 409) staff.retry();
      }
    });
  }

  return (
    <section className="admin-section">
      <div className="admin-section-heading">
        <h2>Сотрудники</h2>
        <Button
          disabled={action.pending || staff.loading || Boolean(staff.error)}
          onClick={() => {
            setFeedback(undefined);
            setFormOpen(!formOpen);
          }}
        >
          {formOpen ? 'Закрыть форму' : '+ Добавить сотрудника'}
        </Button>
      </div>

      <ApiListStatus {...staff} disabled={action.pending} />
      {editing && (
        <EditStaffForm
          key={editing.id}
          member={editing}
          onCancel={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            staff.retry();
            setFeedback({ message: 'Сотрудник обновлён.' });
          }}
        />
      )}
      {formOpen && (
        <StaffForm
          disabled={action.pending || staff.loading || Boolean(staff.error)}
          onSave={saveStaff}
          onCancel={() => {
            setFormOpen(false);
            setFeedback(undefined);
          }}
        />
      )}
      {feedback && (
        <p className="form-message" role={feedback.error ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {!staff.loading &&
        !staff.error &&
        (staff.items.length === 0 ? (
          <Card>
            <p>Сотрудники пока не добавлены.</p>
          </Card>
        ) : (
          <Table
            label="Сотрудники"
            headers={['Имя', 'Роль', 'Email', 'Телефон', 'Доступ', 'Действия']}
          >
            {staff.items.map((member) => (
              <tr role="row" key={member.id}>
                <TableCell label="Имя">
                  <strong>{member.name}</strong>
                </TableCell>
                <TableCell label="Роль">{roleInfo[member.role].label}</TableCell>
                <TableCell label="Email">{member.email}</TableCell>
                <TableCell label="Телефон">{member.phone}</TableCell>
                <TableCell label="Доступ">
                  {member.isActive === false ? 'Заблокирован' : 'Активен'}
                </TableCell>
                <TableCell label="Действия">
                  <Button
                    disabled={action.pending}
                    onClick={() => {
                      setEditing(member);
                      setFormOpen(false);
                    }}
                  >
                    Редактировать
                  </Button>
                </TableCell>
              </tr>
            ))}
          </Table>
        ))}
    </section>
  );
}
