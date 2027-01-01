export const fleet = [
  { id: 'Furia-R', model: 'FURIA', grade: 'R', paint: '#fa2335' },
  { id: 'Veloce-GT', model: 'VELOCE', grade: 'GT', paint: '#ffca10' },
  { id: 'Luce-RS', model: 'LUCE', grade: 'RS', paint: '#ececf0' },
  { id: 'Tempesta-GT', model: 'TEMPESTA', grade: 'GT', paint: '#316eff' },
] as const;

export type ModelId = (typeof fleet)[number]['id'];
export const variant = (id: ModelId) => fleet.find((car) => car.id === id) ?? fleet[0];

export function savedCar(): ModelId {
  try {
    return fleet.find((car) => car.id === localStorage.getItem('rushline.car'))?.id ?? fleet[0].id;
  } catch {
    return fleet[0].id;
  }
}
