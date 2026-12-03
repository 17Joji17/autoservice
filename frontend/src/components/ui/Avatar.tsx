import { useState } from 'react';
import Icon from './Icon';
import './Avatar.css';

type AvatarProps = {
  name: string;
  src?: string;
  size?: 'small' | 'medium' | 'large';
  label?: string;
  onImageError?: (src: string) => void;
};

export default function Avatar({ name, src, size = 'small', label, onImageError }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase('ru-RU');

  return (
    <span
      className={`user-avatar user-avatar--${size}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {src && failedSrc !== src ? (
        <img
          key={src}
          src={src}
          alt=""
          onError={() => {
            setFailedSrc(src);
            onImageError?.(src);
          }}
        />
      ) : (
        initial || <Icon name="user" />
      )}
    </span>
  );
}
