import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';
import * as isoCountries from 'i18n-iso-countries';

@ValidatorConstraint({ name: 'IsISOAlpha3', async: false })
export class IsISOAlpha3Constraint implements ValidatorConstraintInterface {
  validate(countryCode: string, args: ValidationArguments) {
    if (typeof countryCode !== 'string') {
      return false;
    }

    const alpha3Codes = isoCountries.getAlpha3Codes();
    return Object.keys(alpha3Codes).includes(countryCode.toUpperCase());
  }

  defaultMessage(args: ValidationArguments) {
    return 'Country code ($value) is not a valid ISO 3166-1 alpha-3 code';
  }
}
