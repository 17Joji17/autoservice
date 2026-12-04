export const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;
export const MAX_ATTACHMENTS_PER_ORDER = 10;

const ALLOWED_MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.pdf': 'application/pdf',
};

export function validateAttachmentFile(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  const dot = file.name.lastIndexOf('.');
  const extension = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  const expectedMime = ALLOWED_MIME_BY_EXTENSION[extension];

  if ([...file.name].length > 255) return 'Имя файла не должно превышать 255 символов';

  if (!expectedMime) {
    return 'Поддерживаются только JPEG, PNG и PDF';
  }

  if (file.type && file.type.toLowerCase() !== expectedMime) {
    return 'Тип файла не соответствует его расширению';
  }

  if (file.size <= 0 || file.size > MAX_ATTACHMENT_SIZE) {
    return 'Размер файла должен быть от 1 байта до 10 МиБ';
  }

  return null;
}

export function selectAttachments<T extends Pick<File, 'name' | 'size' | 'type'>>(
  files: T[],
  existingCount: number,
) {
  const accepted: T[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const validationError = validateAttachmentFile(file);
    if (validationError) {
      errors.push(`«${file.name}»: ${validationError}`);
    } else if (existingCount + accepted.length >= MAX_ATTACHMENTS_PER_ORDER) {
      errors.push(`«${file.name}»: достигнут лимит вложений`);
    } else {
      accepted.push(file);
    }
  }
  return { accepted, errors };
}
