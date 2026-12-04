export const avatarMimeTypes = ['image/jpeg', 'image/png'];
const maxAvatarBytes = 5 * 1024 * 1024;

export function avatarPhotoError(file: Pick<File, 'type' | 'size'>) {
  if (!avatarMimeTypes.includes(file.type)) return 'Выберите изображение JPEG или PNG.';
  if (!file.size) return 'Файл пуст. Выберите другое изображение.';
  if (file.size > maxAvatarBytes) return 'Фото должно занимать не более 5 МиБ.';
  return '';
}
