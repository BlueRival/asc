// The schema of a value: any validator that implements Standard Schema version 1
// (https://standardschema.dev), such as a schema of zod, valibot or arktype. ASC checks each
// value that comes from outside it, so a value it hands back always matches the type.

/**
 * A value nothing has checked yet. Only a schema may turn it into a typed value. It is the
 * type that the checks of JavaScript itself take, so the types of ASC need no package.
 */
export type Unchecked = Parameters<NumberConstructor['isInteger']>[0];

/** One problem a schema found. */
export interface SchemaIssue {
  readonly message: string;
}

/** What a schema returns: the checked value, or the problems it found. */
export type SchemaResult<V> =
  | { readonly value: V; readonly issues?: undefined }
  | { readonly issues: readonly SchemaIssue[] };

/** A Standard Schema version 1 whose output is V. */
export interface Schema<V> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: Unchecked,
    ) => Promise<SchemaResult<V>> | SchemaResult<V>;
  };
}

/** The value as the schema outputs it. Throws an Error that lists every problem. */
export async function checkValue<V>(
  schema: Schema<V>,
  value: Unchecked,
): Promise<V> {
  const result = await schema['~standard'].validate(value);
  if (result.issues !== undefined) {
    const problems = result.issues.map(issue => issue.message).join('; ');
    throw new Error(`The value does not match the schema: ${problems}`);
  }
  return result.value;
}
