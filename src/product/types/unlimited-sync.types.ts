export interface UnlimitedSyncRequest {
  region: string;
  validityDays: number;
  countries: string[];
}

export interface UnlimitedSyncResult {
  planTypeId: string;
  planTypeName: string;
  templateId?: number;
  status: 'success' | 'failed';
  operation?: 'created' | 'updated';
  originalPrice?: string;
  finalPrice?: number;
  error?: string;
  policyId?: number;
  policyName?: string;
}

export interface UnlimitedSyncSummary {
  totalPlanTypes: number;
  processedCount: number;
  createdTemplates: number;
  updatedTemplates: number;
  failedTemplates: number;
}

export interface FilterStepCounts {
  planTypes: {
    afterPolicyFilter: number;
    afterValidityFilter: number;
    afterRegionFilter: number;
    afterCountriesFilter: number;
  };
  mayaProducts: {
    afterUnlimitedFilter: number;
    afterDurationFilter: number;
    afterRegionFilter: number;
    afterCountriesFilter: number;
  };
}

export interface UnlimitedSyncRequest {
  region: string;
  validityDays: number;
  countries: string[];
}

export interface UnlimitedSyncResult {
  planTypeId: string;
  planTypeName: string;
  templateId?: number;
  status: 'success' | 'failed';
  operation?: 'created' | 'updated';
  originalPrice?: string;
  finalPrice?: number;
  error?: string;
  policyId?: number;
  policyName?: string;
  templateGroup?: string;
}

export interface UnlimitedSyncSummary {
  totalPlanTypes: number;
  processedCount: number;
  createdTemplates: number;
  updatedTemplates: number;
  failedTemplates: number;
}

// constants/region.constants.ts
export const REGION_MAPPINGS = {
  Europe: 'europe',
  Asia: 'asia',
  'Middle East': 'middle_east',
  Caucasus: 'caucasus',
  Balkans: 'balkans',
  'Latin America': 'latam',
  Oceania: 'oceania',
  Caribbean: 'caribbean',
} as const;

export const REGION_COUNTRIES = {
  Europe: [
    'AND',
    'AUT',
    'BEL',
    'BGR',
    'HRV',
    'CYP',
    'CZE',
    'DNK',
    'EST',
    'FRO',
    'FIN',
    'FRA',
    'DEU',
    'GRC',
    'HUN',
    'ISL',
    'IRL',
    'ITA',
    'LVA',
    'LIE',
    'LTU',
    'LUX',
    'MLT',
    'NLD',
    'NOR',
    'POL',
    'PRT',
    'ROU',
    'SMR',
    'SVK',
    'SVN',
    'ESP',
    'SWE',
    'CHE',
    'GBR',
    'UKR',
  ],
  Asia: [
    'AUS',
    'CHN',
    'HKG',
    'IDN',
    'MAC',
    'MYS',
    'NZL',
    'PHL',
    'SGP',
    'TWN',
    'THA',
    'VNM',
  ],
  'Middle East': ['EGY', 'IRQ', 'JOR', 'KWT', 'OMN', 'QAT', 'SAU', 'TUR'],
  Caucasus: ['ARM', 'AZE', 'GEO', 'KAZ', 'KGZ', 'UZB'],
  Balkans: ['ALB', 'BIH', 'BGR', 'HRV', 'GRC', 'XKX', 'MKD', 'MNE', 'SRB'],
  'Latin America': [
    'ARG',
    'BOL',
    'ECU',
    'NIC',
    'SLV',
    'PAN',
    'BRA',
    'GTM',
    'PRY',
    'HND',
    'PER',
    'CRI',
    'MEX',
    'CHL',
    'COL',
    'URY',
    'USA',
    'CAN',
    'VEN',
  ],
  Oceania: ['AUS', 'NZL'],
  Caribbean: [
    'AIA',
    'ATG',
    'BHS',
    'BRB',
    'VGB',
    'CYM',
    'DMA',
    'DOM',
    'GRD',
    'JAM',
    'MSR',
    'PRI',
    'KNA',
    'LCA',
    'VCT',
    'TCA',
    'VIR',
    'CUW',
    'ANT',
    'SXM',
    'MAF',
    'BLM',
  ],
} as const;
