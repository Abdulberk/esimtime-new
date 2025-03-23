//src/product/constants/traffic-policies.constants.ts
// Limit Politikaları (Maksimum Veri Miktarı)
export const DATA_LIMIT_POLICIES = {
  MAX_100MB: 25,
  MAX_500MB: 26,
  MAX_1GB: 14,
  MAX_2GB: 13,
  MAX_3GB: 12,
  MAX_5GB: 11,
  MAX_8GB: 10,
  MAX_10GB: 9,
  MAX_15GB: 8,
  MAX_20GB: 7,
  MAX_30GB: 6,
} as const;

// Günlük Kotalar (Daily Policies)
export const DAILY_QUOTA_POLICIES = {
  // Günlük kota, sonra 128Kbps
  DAILY_100MB_THEN_128KBPS: 29,

  // Günlük kota, sonra 200Kbps
  DAILY_100MB_THEN_200KBPS: 30,

  // Günlük kota, sonra 500Kbps
  DAILY_500MB_THEN_500KBPS: 32,
  DAILY_1GB_THEN_500KBPS: 19,
  DAILY_2GB_THEN_500KBPS: 18,
  DAILY_3GB_THEN_500KBPS: 17,
  DAILY_5GB_THEN_500KBPS: 16,
  DAILY_10GB_THEN_500KBPS: 15,

  // Günlük kota, sonra 1Mbps
  DAILY_1GB_THEN_1MBPS: 24,
  DAILY_2GB_THEN_1MBPS: 31,
  DAILY_3GB_THEN_1MBPS: 23,
  DAILY_5GB_THEN_1MBPS: 22,
  DAILY_10GB_THEN_1MBPS: 21,
} as const;

// Hız Kısıtlı Sınırsız Politikalar (Throttle)
export const THROTTLE_POLICIES = {
  UNLIMITED_100KBPS: 28,
  UNLIMITED_300KBPS: 5,
  UNLIMITED_500KBPS: 27,
  UNLIMITED_1MBPS: 4,
  UNLIMITED_3MBPS: 3,
  UNLIMITED_5MBPS: 2,
} as const;

// Sınırsız Tam Hızlı Politikalar
export const UNLIMITED_POLICIES = {
  UNLIMITED_FULL_SPEED: 1,
} as const;

// Hibrit Politikalar (Belirli bir GB'a kadar tam hız, sonra kısıtlı)
export const HYBRID_POLICIES = {
  GB_25_THEN_1MBPS: 33,
  GB_50_THEN_1MBPS: 34,
  GB_100_THEN_1MBPS: 35,
  GB_200_THEN_1MBPS: 36,
} as const;

// Politika Tipi Enum
export enum PolicyType {
  LIMIT = 'LIMIT', // Maksimum veri kotası
  DAILY = 'DAILY', // Günlük veri kotası
  THROTTLE = 'THROTTLE', // Hız kısıtlı sınırsız
  HYBRID = 'HYBRID', // Belirli GB'a kadar tam hız, sonra kısıtlı
}

// Yardımcı Fonksiyonlar
/**
 * Bir değerin array içinde olup olmadığını kontrol eder (tip güvenli)
 */
function includesValue<T>(arr: readonly T[], value: unknown): boolean {
  return arr.some((item) => item === value);
}
/**
 * Politika ID'sine göre policy adını döndürür
 */
export function getPolicyNameById(policyId: number): string {
  const allPolicies = {
    ...DATA_LIMIT_POLICIES,
    ...DAILY_QUOTA_POLICIES,
    ...THROTTLE_POLICIES,
    ...UNLIMITED_POLICIES,
    ...HYBRID_POLICIES,
  };

  // ID'den ada dönüştür
  const policyNames = Object.entries(allPolicies).reduce(
    (acc, [name, id]) => {
      acc[id] = name;
      return acc;
    },
    {} as Record<number, string>,
  );

  return policyNames[policyId] || `UNKNOWN_POLICY_${policyId}`;
}

/**
 * Politika tipine göre kısa açıklama döndürür
 */
export function getPolicyDescription(policyId: number): string {
  // Limit politikaları
  if (includesValue(Object.values(DATA_LIMIT_POLICIES), policyId)) {
    const maxValues: Record<number, string> = {
      [DATA_LIMIT_POLICIES.MAX_100MB]: '100MB',
      [DATA_LIMIT_POLICIES.MAX_500MB]: '500MB',
      [DATA_LIMIT_POLICIES.MAX_1GB]: '1GB',
      [DATA_LIMIT_POLICIES.MAX_2GB]: '2GB',
      [DATA_LIMIT_POLICIES.MAX_3GB]: '3GB',
      [DATA_LIMIT_POLICIES.MAX_5GB]: '5GB',
      [DATA_LIMIT_POLICIES.MAX_8GB]: '8GB',
      [DATA_LIMIT_POLICIES.MAX_10GB]: '10GB',
      [DATA_LIMIT_POLICIES.MAX_15GB]: '15GB',
      [DATA_LIMIT_POLICIES.MAX_20GB]: '20GB',
      [DATA_LIMIT_POLICIES.MAX_30GB]: '30GB',
    };
    return `Maximum Data ${maxValues[policyId]}`;
  }

  // Günlük politikalar
  if (includesValue(Object.values(DAILY_QUOTA_POLICIES), policyId)) {
    // Daily policy açıklamalarını manuel olarak tanımla
    const dailyDescriptions: Record<number, string> = {
      [DAILY_QUOTA_POLICIES.DAILY_100MB_THEN_128KBPS]:
        '100MB per Day, then 128Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_100MB_THEN_200KBPS]:
        '100MB per Day, then 200Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_500MB_THEN_500KBPS]:
        '500MB per Day, then 500Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_1GB_THEN_500KBPS]:
        '1GB per Day, then 500Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_2GB_THEN_500KBPS]:
        '2GB per Day, then 500Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_3GB_THEN_500KBPS]:
        '3GB per Day, then 500Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_5GB_THEN_500KBPS]:
        '5GB per Day, then 500Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_10GB_THEN_500KBPS]:
        '10GB per Day, then 500Kbps',
      [DAILY_QUOTA_POLICIES.DAILY_1GB_THEN_1MBPS]: '1GB per Day, then 1Mbps',
      [DAILY_QUOTA_POLICIES.DAILY_2GB_THEN_1MBPS]: '2GB per Day, then 1Mbps',
      [DAILY_QUOTA_POLICIES.DAILY_3GB_THEN_1MBPS]: '3GB per Day, then 1Mbps',
      [DAILY_QUOTA_POLICIES.DAILY_5GB_THEN_1MBPS]: '5GB per Day, then 1Mbps',
      [DAILY_QUOTA_POLICIES.DAILY_10GB_THEN_1MBPS]: '10GB per Day, then 1Mbps',
    };
    return dailyDescriptions[policyId] || 'Daily Quota Plan';
  }

  // Throttle politikaları
  if (includesValue(Object.values(THROTTLE_POLICIES), policyId)) {
    const throttleDescriptions: Record<number, string> = {
      [THROTTLE_POLICIES.UNLIMITED_100KBPS]: 'Unlimited Data at 100Kbps',
      [THROTTLE_POLICIES.UNLIMITED_300KBPS]: 'Unlimited Data at 300Kbps',
      [THROTTLE_POLICIES.UNLIMITED_500KBPS]: 'Unlimited Data at 500Kbps',
      [THROTTLE_POLICIES.UNLIMITED_1MBPS]: 'Unlimited Data at 1Mbps',
      [THROTTLE_POLICIES.UNLIMITED_3MBPS]: 'Unlimited Data at 3Mbps',
      [THROTTLE_POLICIES.UNLIMITED_5MBPS]: 'Unlimited Data at 5Mbps',
    };
    return throttleDescriptions[policyId] || 'Throttled Speed';
  }

  // Unlimited politikalar
  if (includesValue(Object.values(UNLIMITED_POLICIES), policyId)) {
    return 'Unlimited Data';
  }

  // Hibrit politikalar
  if (includesValue(Object.values(HYBRID_POLICIES), policyId)) {
    const hybridDescriptions: Record<number, string> = {
      [HYBRID_POLICIES.GB_25_THEN_1MBPS]:
        '25GB Full Speed, then Unlimited 1Mbps',
      [HYBRID_POLICIES.GB_50_THEN_1MBPS]:
        '50GB Full Speed, then Unlimited 1Mbps',
      [HYBRID_POLICIES.GB_100_THEN_1MBPS]:
        '100GB Full Speed, then Unlimited 1Mbps',
      [HYBRID_POLICIES.GB_200_THEN_1MBPS]:
        '200GB Full Speed, then Unlimited 1Mbps',
    };
    return hybridDescriptions[policyId] || 'Hybrid Plan';
  }

  return 'Unknown Policy';
}

/**
 * GB değeri ve politika tipine göre uygun politika ID'sini seçer
 */
export function selectPolicyIdForDataSize(
  sizeGb: number,
  policyType: PolicyType = PolicyType.LIMIT,
): number {
  // Limit politikaları (varsayılan)
  if (policyType === PolicyType.LIMIT) {
    if (sizeGb <= 0.1) return DATA_LIMIT_POLICIES.MAX_100MB;
    if (sizeGb <= 0.5) return DATA_LIMIT_POLICIES.MAX_500MB;
    if (sizeGb <= 1) return DATA_LIMIT_POLICIES.MAX_1GB;
    if (sizeGb <= 2) return DATA_LIMIT_POLICIES.MAX_2GB;
    if (sizeGb <= 3) return DATA_LIMIT_POLICIES.MAX_3GB;
    if (sizeGb <= 5) return DATA_LIMIT_POLICIES.MAX_5GB;
    if (sizeGb <= 8) return DATA_LIMIT_POLICIES.MAX_8GB;
    if (sizeGb <= 10) return DATA_LIMIT_POLICIES.MAX_10GB;
    if (sizeGb <= 15) return DATA_LIMIT_POLICIES.MAX_15GB;
    if (sizeGb <= 20) return DATA_LIMIT_POLICIES.MAX_20GB;
    if (sizeGb <= 30) return DATA_LIMIT_POLICIES.MAX_30GB;
    return UNLIMITED_POLICIES.UNLIMITED_FULL_SPEED;
  }

  // Günlük politikalar
  if (policyType === PolicyType.DAILY) {
    // Günlük verinin %20'si kadar günlük kota
    const dailyQuota = Math.ceil(sizeGb * 0.2);

    if (dailyQuota <= 0.1) return DAILY_QUOTA_POLICIES.DAILY_100MB_THEN_128KBPS;
    if (dailyQuota <= 0.5) return DAILY_QUOTA_POLICIES.DAILY_500MB_THEN_500KBPS;
    if (dailyQuota <= 1) return DAILY_QUOTA_POLICIES.DAILY_1GB_THEN_1MBPS;
    if (dailyQuota <= 2) return DAILY_QUOTA_POLICIES.DAILY_2GB_THEN_1MBPS;
    if (dailyQuota <= 3) return DAILY_QUOTA_POLICIES.DAILY_3GB_THEN_1MBPS;
    if (dailyQuota <= 5) return DAILY_QUOTA_POLICIES.DAILY_5GB_THEN_1MBPS;
    return DAILY_QUOTA_POLICIES.DAILY_10GB_THEN_1MBPS;
  }

  // Hız kısıtlı sınırsız
  if (policyType === PolicyType.THROTTLE) {
    if (sizeGb <= 1) return THROTTLE_POLICIES.UNLIMITED_100KBPS;
    if (sizeGb <= 3) return THROTTLE_POLICIES.UNLIMITED_500KBPS;
    if (sizeGb <= 5) return THROTTLE_POLICIES.UNLIMITED_1MBPS;
    if (sizeGb <= 10) return THROTTLE_POLICIES.UNLIMITED_3MBPS;
    return THROTTLE_POLICIES.UNLIMITED_5MBPS;
  }

  // Hibrit politikalar
  if (policyType === PolicyType.HYBRID) {
    if (sizeGb <= 25) return HYBRID_POLICIES.GB_25_THEN_1MBPS;
    if (sizeGb <= 50) return HYBRID_POLICIES.GB_50_THEN_1MBPS;
    if (sizeGb <= 100) return HYBRID_POLICIES.GB_100_THEN_1MBPS;
    return HYBRID_POLICIES.GB_200_THEN_1MBPS;
  }

  // Varsayılan olarak 1GB maksimum veri politikası
  return DATA_LIMIT_POLICIES.MAX_1GB;
}
