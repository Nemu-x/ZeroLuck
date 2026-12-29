/** Small runtime schemas. Objects are strict: an unknown or missing key fails. */

export type Check<T> = (value: unknown) => value is T;
export type Infer<C> = C extends Check<infer T> ? T : never;

type Shape = Readonly<Record<string, Check<unknown>>>;
type FromShape<S extends Shape> = { readonly [K in keyof S]: Infer<S[K]> };

export const text =
  (pattern: RegExp): Check<string> =>
  (v): v is string =>
    typeof v === 'string' && pattern.test(v);

export const integer =
  (max: number): Check<number> =>
  (v): v is number =>
    Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;

export const oneOf =
  <const T extends readonly (string | number | boolean)[]>(...values: T): Check<T[number]> =>
  (v): v is T[number] =>
    (values as readonly unknown[]).includes(v);

export const nullable =
  <T>(check: Check<T>): Check<T | null> =>
  (v): v is T | null =>
    v === null || check(v);

export const list =
  <T>(check: Check<T>, max: number): Check<readonly T[]> =>
  (v): v is readonly T[] =>
    Array.isArray(v) && v.length <= max && v.every((item) => check(item));

export const object =
  <S extends Shape>(shape: S): Check<FromShape<S>> =>
  (v): v is FromShape<S> => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
    const keys = Object.keys(shape);
    return (
      Object.keys(v).length === keys.length &&
      keys.every((k) => Object.hasOwn(v, k) && shape[k]?.((v as Record<string, unknown>)[k]))
    );
  };

export const flag = oneOf(true, false);
