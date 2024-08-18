import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';

@ValidatorConstraint({ name: 'atLeastOneField', async: false })
export class AtLeastOneFieldConstraint implements ValidatorConstraintInterface {
  validate(value: any, args: ValidationArguments) {
    const object = args.object as any;
    const relatedProperties = args.constraints[0];
    return relatedProperties.some((field: string) => !!object[field]);
  }

  defaultMessage(args: ValidationArguments) {
    return `En az bir alanın doldurulması gerekiyor: ${args.constraints[0].join(', ')}`;
  }
}

export function AtLeastOneField(
  property: string[],
  validationOptions?: ValidationOptions,
) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      target: object.constructor,
      propertyName: propertyName,
      options: validationOptions,
      constraints: [property],
      validator: AtLeastOneFieldConstraint,
    });
  };
}


