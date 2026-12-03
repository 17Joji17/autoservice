import { useEffect, useState } from 'react';
import Icon from '../../components/ui/Icon';
import type { Vehicle } from './types';
import type { VehiclePhotoCache } from './vehiclePhotoData';

function VehiclePhotoImage({ vehicle, cache }: { vehicle: Vehicle; cache: VehiclePhotoCache }) {
  const [result, setResult] = useState<{ cache: VehiclePhotoCache; url?: string }>();
  const { id, photoVersion } = vehicle;
  useEffect(() => {
    let disposed = false;
    let url: string | undefined;
    if (photoVersion) {
      cache.load({ id, photoVersion })?.then(
        (photo) => {
          if (disposed) return;
          url = URL.createObjectURL(photo);
          setResult({ cache, url });
        },
        () => {
          if (!disposed) setResult({ cache });
        },
      );
    }
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [cache, id, photoVersion]);

  const current = result?.cache === cache ? result : undefined;
  return (
    <span className="vehicle-photo">
      {current?.url ? (
        <img src={current.url} alt="" onError={() => setResult({ cache })} />
      ) : (
        <>
          <Icon name="car" />
          <span className="vehicle-photo-caption">
            {!photoVersion ? 'Без фото' : current ? 'Фото недоступно' : 'Загружаем фото…'}
          </span>
        </>
      )}
    </span>
  );
}

export default function VehiclePhoto(props: { vehicle: Vehicle; cache: VehiclePhotoCache }) {
  return <VehiclePhotoImage key={`${props.vehicle.id}/${props.vehicle.photoVersion}`} {...props} />;
}
