import Button from './Button';

type ApiListStatusProps = {
  loading: boolean;
  error: string;
  retry: () => void;
  disabled?: boolean;
};

export default function ApiListStatus({ loading, error, retry, disabled }: ApiListStatusProps) {
  if (loading) return <p role="status">Загрузка…</p>;
  if (!error) return null;

  return (
    <div>
      <p className="form-message" role="alert">
        {error}
      </p>
      <Button variant="secondary" onClick={retry} disabled={disabled}>
        Повторить загрузку
      </Button>
    </div>
  );
}
