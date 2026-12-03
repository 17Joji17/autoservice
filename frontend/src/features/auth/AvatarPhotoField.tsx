import { useEffect, useRef, useState } from 'react';

import Avatar from '../../components/ui/Avatar';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { avatarMimeTypes, avatarPhotoError } from './avatarPhoto';

type AvatarPhotoFieldProps = {
  name: string;
  disabled?: boolean;
  currentSrc?: string;
};

export default function AvatarPhotoField({ name, disabled, currentSrc }: AvatarPhotoFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrl = useRef<string>(undefined);
  const [previewUrl, setPreviewUrl] = useState<string>();
  const [error, setError] = useState('');

  useEffect(
    () => () => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );

  function clearPreview(message = '') {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = undefined;
    if (inputRef.current) inputRef.current.value = '';
    setPreviewUrl(undefined);
    setError(message);
  }

  function selectPhoto(file: File) {
    const message = avatarPhotoError(file);
    if (message) {
      clearPreview(message);
      return;
    }
    const url = URL.createObjectURL(file);
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = url;
    setPreviewUrl(url);
    setError('');
  }

  return (
    <div className="avatar-photo-field">
      <Avatar
        name={name}
        size="large"
        src={previewUrl ?? currentSrc}
        label={previewUrl ? 'Предпросмотр фотографии профиля' : 'Текущая аватарка'}
        onImageError={(src) => {
          if (objectUrl.current === src) clearPreview('Не удалось открыть изображение.');
        }}
      />
      <div className="avatar-photo-controls">
        <Input
          ref={inputRef}
          label="Фотография профиля (необязательно)"
          type="file"
          accept={avatarMimeTypes.join(',')}
          disabled={disabled}
          hint="JPEG или PNG до 5 МиБ. Фото доступно только для предпросмотра и пока не сохраняется в учётной записи."
          error={error}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) selectPhoto(file);
          }}
        />
        {previewUrl && (
          <Button
            variant="outline"
            type="button"
            disabled={disabled}
            onClick={() => {
              clearPreview();
              inputRef.current?.focus();
            }}
          >
            Отменить выбор фото
          </Button>
        )}
      </div>
    </div>
  );
}
