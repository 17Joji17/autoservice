import { useAuth, roleInfo } from '../context/AuthContext';
import Avatar from '../components/ui/Avatar';
import Card from '../components/ui/Card';
import ProfileSection from '../features/auth/ProfileSection';

import './ClientPage.css';

export default function ProfilePage() {
  const { user } = useAuth();
  return (
    <div className="client-page">
      <header className="client-heading">
        <h1>Профиль</h1>
        <p>Данные вашей учётной записи</p>
      </header>
      {user && (
        <Card className="profile-identity">
          <Avatar name={user.name} size="medium" />
          <div>
            <h2>{user.name}</h2>
            <p>{roleInfo[user.role].label}</p>
          </div>
        </Card>
      )}
      <ProfileSection />
    </div>
  );
}
