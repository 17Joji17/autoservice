import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import Avatar from '../../components/ui/Avatar';
import AvatarPhotoField from './AvatarPhotoField';
import { avatarPhotoError } from './avatarPhoto';

describe('profile avatar', () => {
  it('uses the first code point of the trimmed name and supports different sizes', () => {
    const markup = renderToStaticMarkup(<Avatar name="  жукова Екатерина" size="medium" />);
    expect(markup).toContain('user-avatar--medium');
    expect(markup).toContain('>Ж</span>');
    expect(markup).not.toContain('Екатерина');
  });

  it('renders an image and exposes its preview label', () => {
    const markup = renderToStaticMarkup(
      <Avatar
        name="Иван"
        src="blob:preview"
        size="large"
        label="Предпросмотр фотографии профиля"
      />,
    );
    expect(markup).toContain('user-avatar--large');
    expect(markup).toContain('aria-label="Предпросмотр фотографии профиля"');
    expect(markup).toContain('src="blob:preview"');
  });

  it('labels the optional input and explains that photos are for previews only', () => {
    const markup = renderToStaticMarkup(<AvatarPhotoField name="Иван" />);
    expect(markup).toContain('Фотография профиля (необязательно)');
    expect(markup).toContain('accept="image/jpeg,image/png"');
    expect(markup).toContain('пока не сохраняется');
    expect(markup).not.toContain('required');
  });
});

describe('profile image validation', () => {
  const maxBytes = 5 * 1024 * 1024;

  it.each(['image/jpeg', 'image/png'])('accepts supported %s files up to exactly 5 MiB', (type) => {
    expect(avatarPhotoError({ type, size: maxBytes })).toBe('');
  });

  it('rejects unsupported, empty and oversized files', () => {
    expect(avatarPhotoError({ type: 'image/gif', size: 10 })).toMatch(/JPEG или PNG/);
    expect(avatarPhotoError({ type: 'image/png', size: 0 })).toMatch(/пуст/);
    expect(avatarPhotoError({ type: 'image/jpeg', size: maxBytes + 1 })).toMatch(/5 МиБ/);
  });
});
