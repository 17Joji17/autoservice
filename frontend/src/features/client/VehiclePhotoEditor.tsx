import { useEffect, useRef, useState } from 'react';
import { ApiError, apiErrorMessage } from '../../api/client';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { validateVehiclePhoto } from './vehiclePhotoData';

export default function VehiclePhotoEditor({
  hasPhoto,
  pending,
  onSave,
}: {
  hasPhoto: boolean;
  pending: boolean;
  onSave: (file: File | null) => Promise<void>;
}) {
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  const currentUrl = useRef<string>(undefined);
  const selection = useRef(0);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');

  useEffect(
    () => () => {
      selection.current++;
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    },
    [],
  );

  function clearPreview() {
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    currentUrl.current = undefined;
    setPreview(undefined);
  }

  async function select(file?: File) {
    const attempt = ++selection.current;
    clearPreview();
    setError('');
    setChecking(Boolean(file));
    if (!file) return;
    const message = await validateVehiclePhoto(file);
    if (attempt !== selection.current) return;
    setChecking(false);
    if (message) {
      setError(message);
      return;
    }
    const url = URL.createObjectURL(file);
    currentUrl.current = url;
    setPreview({ file, url });
  }

  async function save(file: File | null) {
    setError('');
    try {
      await onSave(file);
      clearPreview();
    } catch (error) {
      setError(
        error instanceof ApiError && error.status === 422
          ? 'Сервер отклонил фото. Проверьте формат и размеры изображения.'
          : apiErrorMessage(error),
      );
    }
  }

  return (
    <div className="vehicle-photo-editor">
      <Input
        type="file"
        label={hasPhoto ? 'Заменить фото' : 'Добавить фото'}
        accept="image/jpeg,image/png"
        disabled={pending}
        onChange={(event) => {
          void select(event.currentTarget.files?.[0]);
          event.currentTarget.value = '';
        }}
      />
      {checking && <p role="status">Проверяем изображение…</p>}
      {error && (
        <p role="alert" className="form-message">
          {error}
        </p>
      )}
      {preview && (
        <span className="vehicle-photo">
          <img src={preview.url} alt="Предпросмотр фото" />
        </span>
      )}
      <div className="vehicle-card-actions">
        {preview && (
          <>
            <Button loading={pending} disabled={pending} onClick={() => void save(preview.file)}>
              Сохранить фото
            </Button>
            <Button variant="outline" disabled={pending} onClick={clearPreview}>
              Отменить выбор
            </Button>
          </>
        )}
        {hasPhoto && (
          <Button variant="outline" disabled={pending || checking} onClick={() => void save(null)}>
            Удалить фото
          </Button>
        )}
      </div>
    </div>
  );
}
