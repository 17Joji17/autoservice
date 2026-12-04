import type { Vehicle } from './types';

const maxBytes = 5 * 1024 * 1024;

export async function validateVehiclePhoto(file: File) {
  if (!['image/jpeg', 'image/png'].includes(file.type)) return 'Выберите изображение JPEG или PNG.';
  if (!file.size || file.size > maxBytes) return 'Размер фото должен быть от 1 байта до 5 МиБ.';
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (width > 12_000 || height > 12_000 || width * height > 40_000_000) {
      return 'Фото должно быть до 40 Мп и не более 12 000 пикселей по каждой стороне.';
    }
    return '';
  } catch {
    return 'Не удалось прочитать изображение.';
  }
}

export function createVehiclePhotoCache(fetchPhoto: (id: number) => Promise<Blob>) {
  const entries = new Map<number, { version: string; photo: Promise<Blob> }>();
  return {
    load({ id, photoVersion }: Pick<Vehicle, 'id' | 'photoVersion'>) {
      if (!photoVersion) return;
      const cached = entries.get(id);
      if (cached?.version === photoVersion) return cached.photo;
      const photo = fetchPhoto(id).catch((error: unknown) => {
        if (entries.get(id)?.photo === photo) entries.delete(id);
        throw error;
      });
      entries.set(id, { version: photoVersion, photo });
      return photo;
    },
    retain(vehicles: Vehicle[]) {
      const versions = new Map(vehicles.map(({ id, photoVersion }) => [id, photoVersion]));
      for (const [id, entry] of entries) {
        if (versions.get(id) !== entry.version) entries.delete(id);
      }
    },
  };
}

export type VehiclePhotoCache = ReturnType<typeof createVehiclePhotoCache>;
