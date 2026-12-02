export type Vehicle = {
  id: number;
  brand: string;
  model: string;
  year: number;
  licensePlate: string;
};

export type Service = {
  id: number;
  name: string;
  description: string;
  price: number;
  durationMinutes: number;
  isAvailable?: boolean;
};
