export enum TemplateType {
  LOCAL = 'local',
  REGIONAL = 'regional',
  WORLDWIDE = 'worldwide',
}

export enum RegionType {
  EUROPE = 'europe',
  ASIA = 'asia',
  CARIBBEAN = 'caribbean',
  CAUCASUS = 'caucasus',
  BALKANS = 'balkans',
  MIDDLE_EAST = 'middle_east',
  LATAM = 'latam',
  OCEANIA = 'oceania',
  AFRICA = 'africa',
}

export const regionDetails: Record<
  RegionType,
  { name: string; description: string }
> = {
  [RegionType.EUROPE]: {
    name: 'Europe',
    description: 'Coverage across European countries',
  },
  [RegionType.ASIA]: {
    name: 'Asia',
    description: 'Coverage across Asian countries',
  },
  [RegionType.CARIBBEAN]: {
    name: 'Caribbean',
    description: 'Coverage across Caribbean islands',
  },
  [RegionType.CAUCASUS]: {
    name: 'Caucasus',
    description: 'Coverage in Caucasus region',
  },
  [RegionType.BALKANS]: {
    name: 'Balkans',
    description: 'Coverage across Balkan countries',
  },
  [RegionType.MIDDLE_EAST]: {
    name: 'Middle East',
    description: 'Coverage across Middle Eastern countries',
  },
  [RegionType.LATAM]: {
    name: 'Latin America',
    description: 'Coverage across Latin American countries',
  },
  [RegionType.OCEANIA]: {
    name: 'Oceania',
    description: 'Coverage across Oceanic countries',
  },
  [RegionType.AFRICA]: {
    name: 'Africa',
    description: 'Coverage across African countries',
  },
};
