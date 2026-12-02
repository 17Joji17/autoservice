import { useState } from 'react';

import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { useAuth } from '../../context/AuthContext';
import type { ClientFormData } from '../client/clientSchema';
import EditClientForm from '../client/EditClientForm';

export default function ProfileSection() {
  const { user, updateProfile } = useAuth();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState('');

  if (!user) return null;

  async function saveProfile(data: ClientFormData) {
    await updateProfile(data);
    setEditing(false);
    setNotice('Личные данные успешно обновлены');
  }

  return (
    <section className="client-section">
      <div className="client-section-title">
        <h2>Личные данные</h2>

        {!editing && (
          <Button
            variant="secondary"
            onClick={() => {
              setEditing(true);
              setNotice('');
            }}
          >
            Редактировать
          </Button>
        )}
      </div>

      {editing ? (
        <div className="vehicle-add-form">
          <EditClientForm client={user} onSave={saveProfile} onCancel={() => setEditing(false)} />
        </div>
      ) : (
        <Card>
          <div className="client-info">
            <p>
              <strong>Имя:</strong> {user.name}
            </p>
            <p>
              <strong>Email:</strong> {user.email}
            </p>
            <p>
              <strong>Телефон:</strong> {user.phone}
            </p>
          </div>
        </Card>
      )}

      {notice && (
        <p className="form-message" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
