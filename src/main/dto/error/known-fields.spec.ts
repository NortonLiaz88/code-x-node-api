import 'reflect-metadata';
import { readdirSync } from 'fs';
import { join } from 'path';
import { defaultMetadataStorage } from 'class-transformer/cjs/storage';
import { getMetadataStorage } from 'class-validator';
import { FieldValidationPipe } from './field-errors';
import { UpdateProfileDto } from 'src/profile/dto/update-profile.dto';
import { UpdateScheduleFormDTO } from 'src/profile/dto/update-schedule.dto';

const SRC = join(__dirname, '../../..');

const controllers = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((file) => /controller\.ts$/.test(file))
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  .flatMap((file) => Object.values(require(join(SRC, file))))
  .filter(
    (value: any) => value?.prototype && Reflect.hasMetadata('path', value),
  );

const checkedFieldsOf = (type: any) =>
  new Set(
    getMetadataStorage()
      .getTargetValidationMetadatas(type, '', false, false)
      // `@IsOptional` alone lets anything through.
      .filter(({ type: check }) => check !== 'conditionalValidation')
      .map(({ propertyName }) => propertyName),
  );

const documentedFieldsOf = (type: any): string[] =>
  (
    Reflect.getMetadata('swagger/apiModelPropertiesArray', type.prototype) ?? []
  ).map((name: string) => name.replace(/^:/, ''));

const BUILT_IN = [Object, String, Number, Boolean, Array, Date, Function];
const isInput = (type: any) =>
  typeof type === 'function' && !BUILT_IN.includes(type) && !!type.prototype;

/** The class and the classes inside it, which `@Type` names. */
const withNested = (type: any, seen = new Set<any>()): any[] => {
  if (!isInput(type) || seen.has(type)) return [];
  seen.add(type);
  return [
    type,
    ...documentedFieldsOf(type).flatMap((field) =>
      withNested(
        defaultMetadataStorage
          .findTypeMetadata(type, field)
          ?.typeFunction?.({} as any),
        seen,
      ),
    ),
  ];
};

/**
 * Each class a route takes from a body, a query or the address, and the
 * classes inside it. Express' own request and response are not inputs.
 */
const inputs = () =>
  controllers.flatMap((controller: any) =>
    Object.getOwnPropertyNames(controller.prototype)
      .filter((name) =>
        Reflect.hasMetadata('method', controller.prototype[name]),
      )
      .flatMap((name) => {
        const types =
          Reflect.getMetadata(
            'design:paramtypes',
            controller.prototype,
            name,
          ) ?? [];
        return types
          .flatMap((type: any) => withNested(type))
          .filter((type: any) => documentedFieldsOf(type).length)
          .map((type: any) => [`${controller.name}.${name}`, type.name, type]);
      }),
  );

describe('the fields that reach a controller', () => {
  it('finds the routes', () => {
    expect(controllers.length).toBeGreaterThan(15);
    expect(inputs().map(([, name]) => name)).toEqual(
      expect.arrayContaining(['AddUserDto', 'UserCreationProfileDto']),
    );
  });

  // The pipe drops a field without a check, so one that was forgotten would
  // arrive empty.
  it.each(inputs())(
    '%s: every field of %s has a check',
    (_route, _dto, type) => {
      const checked = checkedFieldsOf(type);

      expect(documentedFieldsOf(type).filter((f) => !checked.has(f))).toEqual(
        [],
      );
    },
  );

  const pass = (value: object, metatype: any) =>
    new FieldValidationPipe().transform(value, { type: 'body', metatype });

  it('leaves out what the route does not know', async () => {
    expect(
      await pass({ email: 'ana@example.com', nickname: 'x' }, UpdateProfileDto),
    ).toEqual({ email: 'ana@example.com' });
  });

  it('takes the schedule form as the app sends it', async () => {
    const form = {
      name: 'Python',
      icon: 'book',
      color: '#2E7D32',
      goalCount: '3',
      goalFrequency: 1,
      days: [],
      timeSlot: 'MORNING',
      remind: true,
    };

    expect(await pass({ ...form, id: 7 }, UpdateScheduleFormDTO)).toEqual({
      ...form,
      goalCount: 3,
    });
  });
});
