// src/common/utils/region-mapper.ts
export const REGION_MAPPING: { [key: string]: string } = {

  asia: 'apac',
  Asia: 'apac',
  ASIA: 'apac',
  oceania: 'apac',
  middle_east: 'mena',
  Caribbean: 'caribbean',
  caribbean: 'caribbean',
  caucasus: 'caucasus',
  Caucasus: 'caucasus',
  balkans: 'balkans',
  Balkans: 'balkans',
  latam: 'latam',
  Latam: 'latam',
  europe: 'europe',
  Europe: 'europe',
};

export const mapRegion = (region: string): string => {

  if (!region) {
    throw new Error('Region cannot be empty');
  }


  console.log(`Mapping region: ${region}`);


  if (region.length === 2) {
    return region;
  }

  if (region.toLowerCase() === 'asia') {
    return 'apac';
  }

  const mappedRegion =
    REGION_MAPPING[region] || REGION_MAPPING[region.toLowerCase()];

  if (!mappedRegion) {
    throw new Error(
      `Invalid region: ${region}. Region must be either a valid region name or ISO2 country code`,
    );
  }

  console.log(`Mapped to: ${mappedRegion}`);
  return mappedRegion;
};
