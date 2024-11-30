import countries from 'i18n-iso-countries';

export function initializeCountries(): void {
  try {
    import('i18n-iso-countries/langs/en.json').then((module) => {
      countries.registerLocale(module.default);
    });
  } catch (error) {
    console.error('Failed to initialize countries:', error);
  }
}

export { countries };
