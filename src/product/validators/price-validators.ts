import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

@ValidatorConstraint({ name: 'isValidPrice' })
export class IsDecimalValidConstraint implements ValidatorConstraintInterface {
  validate(value: any) {
    const decimalPlaces = value.toString().split('.')[1]?.length;
    if (decimalPlaces > 2) {
      return false;
    }

    if (value < 0) {
      return false;
    }

    return true;
  }
}

export function IsValidPrice(validationOptions?: ValidationOptions) {
  return function (object: any, propertyName: string) {
    registerDecorator({
      name: 'isValidPrice',
      target: object.constructor,
      propertyName: propertyName,
      constraints: [],
      options: validationOptions,
      validator: IsDecimalValidConstraint,
    });
  };
}
